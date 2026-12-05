import hashlib
import re
import sqlite3

from flask import Blueprint, current_app, g
from werkzeug.security import check_password_hash, generate_password_hash

from db import get_db, utc_now
from responses import client_ip, json_payload, ok, rate_limited
from security import (
    clear_auth_cookie,
    csrf_token_for,
    require_auth,
    session_response,
)
from services.demo_data import grant_demo_resources
from services.rate_limit import hit_rate_limit
from services.sessions import create_session, token_digest

bp = Blueprint("auth", __name__, url_prefix="/api/auth")

# Verified against when the email is unknown, so a missing account costs the same time as a wrong
# password and sign-in does not reveal which emails are registered.
_DUMMY_PASSWORD_HASH = generate_password_hash("finora-timing-equaliser")
_EMAIL_PATTERN = re.compile(r"[^\s@]+@[^\s@]+\.[^\s@]+")


@bp.post("/register")
def register():
    wait = hit_rate_limit(
        f"register:ip:{client_ip()}", current_app.config["RATE_LIMIT_REGISTER_PER_HOUR"], 3600
    )
    if wait:
        return rate_limited(wait, "Too many sign-up attempts from this network.")
    payload = json_payload()
    name, email, password = payload.get("name"), payload.get("email"), payload.get("password")
    if not all(isinstance(value, str) for value in (name, email, password)):
        return ok({"error": "Name, email and password are required."}, 400)
    name, email = name.strip(), email.strip().lower()
    if not name or len(name) > 80 or not _EMAIL_PATTERN.fullmatch(email) or len(email) > 254:
        return ok({"error": "Enter a valid name and email address."}, 400)
    if len(password) < 8 or len(password) > 128:
        return ok({"error": "Password must contain 8–128 characters."}, 400)
    db = get_db()
    try:
        cursor = db.execute(
            "INSERT INTO users(name,email,password_hash,created_at) VALUES(?,?,?,?)",
            (name, email, generate_password_hash(password), utc_now()),
        )
        user_id = cursor.lastrowid
        grant_demo_resources(user_id)
        token, expires = create_session(user_id)
        db.commit()
    except sqlite3.IntegrityError:
        db.rollback()
        return ok({"error": "An account with this email already exists."}, 409)
    user = {"id": user_id, "name": name, "email": email}
    return session_response({"user": user, "expiresAt": expires}, 201, token)


@bp.post("/login")
def login():
    payload = json_payload()
    email, password = payload.get("email"), payload.get("password")
    ip = client_ip()
    wait = hit_rate_limit(f"login:ip:{ip}", current_app.config["RATE_LIMIT_LOGIN_PER_IP"], 900)
    if not wait and isinstance(email, str) and email.strip():
        email_key = hashlib.sha256(email.strip().lower().encode("utf-8")).hexdigest()[:32]
        wait = hit_rate_limit(
            f"login:acct:{ip}:{email_key}", current_app.config["RATE_LIMIT_LOGIN_PER_ACCOUNT"], 900
        )
    if wait:
        return rate_limited(wait, "Too many sign-in attempts.")
    if (
        not isinstance(email, str)
        or not isinstance(password, str)
        or not email.strip()
        or not password
    ):
        return ok({"error": "Email and password are required."}, 400)
    user = (
        get_db()
        .execute(
            "SELECT id,name,email,password_hash FROM users WHERE email=? COLLATE NOCASE",
            (email.strip(),),
        )
        .fetchone()
    )
    if not user:
        check_password_hash(_DUMMY_PASSWORD_HASH, password)  # result intentionally ignored
        return ok({"error": "Invalid email or password."}, 401)
    if not check_password_hash(user["password_hash"], password):
        return ok({"error": "Invalid email or password."}, 401)
    token, expires = create_session(user["id"])
    public_user = {"id": user["id"], "name": user["name"], "email": user["email"]}
    return session_response({"user": public_user, "expiresAt": expires}, 200, token)


@bp.post("/logout")
@require_auth
def logout():
    db = get_db()
    db.execute("DELETE FROM auth_sessions WHERE token_hash=?", (token_digest(g.session_token),))
    db.commit()
    response = ok({"status": "logged_out"})
    clear_auth_cookie(response)
    return response


@bp.get("/me")
@require_auth
def me():
    return ok(
        {
            "user": {key: g.current_user[key] for key in ("id", "name", "email")},
            "csrfToken": csrf_token_for(g.session_token),
        }
    )
