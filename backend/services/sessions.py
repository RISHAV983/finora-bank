import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from flask import current_app

from db import get_db, utc_now


def token_digest(token):
    """Only a SHA-256 of the session token is stored, so a leaked database cannot be replayed."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_session(user_id):
    token = secrets.token_urlsafe(32)
    lifetime = timedelta(hours=current_app.config["SESSION_HOURS"])
    expires = (datetime.now(UTC) + lifetime).isoformat(timespec="microseconds")
    db = get_db()
    db.execute(
        "INSERT INTO auth_sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)",
        (token_digest(token), user_id, expires, utc_now()),
    )
    db.commit()
    return token, expires


def purge_expired_sessions():
    """Delete every session whose expiry has passed. Returns how many were removed."""
    db = get_db()
    cursor = db.execute("DELETE FROM auth_sessions WHERE expires_at <= ?", (utc_now(),))
    db.commit()
    return cursor.rowcount
