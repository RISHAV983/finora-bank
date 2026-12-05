"""Authentication, CSRF protection, CORS and security headers."""

import hashlib
import hmac
from functools import wraps

from flask import current_app, g, request
from flask_cors import CORS
from flask_talisman import Talisman

from db import get_db, utc_now
from responses import ok
from services.sessions import token_digest

AUTH_COOKIE_NAME = "finora_session"
AUTH_COOKIE_PATH = "/api"
CSRF_HEADER = "X-CSRF-Token"
SESSION_MODE_HEADER = "X-Finora-Session"
SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
MAX_TOKEN_LENGTH = 256


def csrf_token_for(session_token):
    """Per-session CSRF token.

    It is an HMAC keyed by the secret session token, so it needs no extra storage, differs for
    every session and cannot be computed by a site that does not already hold the session cookie.
    """
    return hmac.new(session_token.encode("utf-8"), b"finora-csrf-v1", hashlib.sha256).hexdigest()


def set_auth_cookie(response, token):
    response.set_cookie(
        AUTH_COOKIE_NAME,
        token,
        max_age=current_app.config["SESSION_HOURS"] * 3600,
        path=AUTH_COOKIE_PATH,
        secure=current_app.config["COOKIE_SECURE"],
        httponly=True,
        samesite="Lax",
    )


def clear_auth_cookie(response):
    response.delete_cookie(
        AUTH_COOKIE_NAME,
        path=AUTH_COOKIE_PATH,
        secure=current_app.config["COOKIE_SECURE"],
        httponly=True,
        samesite="Lax",
    )


def credentials_from_request():
    """Return (session_token, source) with source "bearer", "cookie" or None.

    An Authorization header always wins and is never combined with the cookie. That matters
    for CSRF: a cross-site attacker cannot add a header, so header-authenticated requests
    do not need a CSRF token, while cookie-authenticated ones do.
    """
    header = request.headers.get("Authorization", "")
    if header:
        if not current_app.config["ALLOW_BEARER_AUTH"]:
            return None, None
        scheme, _, token = header.partition(" ")
        if scheme.lower() == "bearer" and token and len(token) <= MAX_TOKEN_LENGTH:
            return token, "bearer"
        return None, None
    token = request.cookies.get(AUTH_COOKIE_NAME, "")
    if token and len(token) <= MAX_TOKEN_LENGTH:
        return token, "cookie"
    return None, None


def csrf_is_valid(session_token):
    supplied = request.headers.get(CSRF_HEADER, "")
    expected = csrf_token_for(session_token)
    return hmac.compare_digest(supplied.encode("utf-8"), expected.encode("utf-8"))


def wants_cookie_session():
    """Browsers opt in with a header; with Bearer mode disabled the cookie is the only mode."""
    if not current_app.config["ALLOW_BEARER_AUTH"]:
        return True
    return request.headers.get(SESSION_MODE_HEADER) == "cookie"


def session_response(body, status, token):
    """Sign-in response: HttpOnly cookie + CSRF token for browsers, or the token for API clients.

    The token is never placed in the body of a cookie-mode response, so page scripts cannot read it.
    """
    payload = {**body, "csrfToken": csrf_token_for(token)}
    cookie_mode = wants_cookie_session()
    if not cookie_mode:
        payload["token"] = token
    response = ok(payload, status)
    if cookie_mode:
        set_auth_cookie(response, token)
    return response


def require_auth(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        token, source = credentials_from_request()
        if not token:
            return ok({"error": "Authentication required."}, 401)
        db = get_db()
        row = db.execute(
            "SELECT u.id,u.name,u.email,s.expires_at FROM auth_sessions s "
            "JOIN users u ON u.id=s.user_id WHERE s.token_hash=?",
            (token_digest(token),),
        ).fetchone()
        if not row or row["expires_at"] <= utc_now():
            if row:
                db.execute("DELETE FROM auth_sessions WHERE token_hash=?", (token_digest(token),))
                db.commit()
            response = ok(
                {"error": "Your session is invalid or expired. Please sign in again."}, 401
            )
            if source == "cookie":
                clear_auth_cookie(response)
            return response
        if source == "cookie" and request.method not in SAFE_METHODS and not csrf_is_valid(token):
            return ok(
                {
                    "error": "Security check failed. Reload the page and try again.",
                    "code": "csrf_failed",
                },
                403,
            )
        g.current_user = dict(row)
        g.session_token = token
        return view(*args, **kwargs)

    return wrapped


def init_security(app):
    """CORS, security headers, the Origin check and no-store caching for the whole app."""
    allowed_origins = app.config["ALLOWED_ORIGINS"]
    CORS(
        app,
        resources={r"/api/*": {"origins": allowed_origins}},
        supports_credentials=True,
        allow_headers=["Content-Type", "Authorization", CSRF_HEADER, SESSION_MODE_HEADER],
    )
    # This service only ever returns JSON, so the strictest possible CSP applies: nothing may be
    # loaded or framed. force_https stays off because Render/Vercel redirect HTTP at the edge
    # (turning it on behind a proxy risks redirect loops and breaks the plain-HTTP health check).
    # HSTS is still sent on every response the proxy marks as HTTPS. The SPA's own CSP is set in
    # frontend/vercel.json.
    Talisman(
        app,
        force_https=False,
        strict_transport_security=True,
        strict_transport_security_max_age=31536000,
        strict_transport_security_include_subdomains=True,
        strict_transport_security_preload=False,
        content_security_policy={
            "default-src": "'none'",
            "frame-ancestors": "'none'",
            "base-uri": "'none'",
            "form-action": "'none'",
        },
        frame_options="DENY",
        referrer_policy="no-referrer",
        x_content_type_options=True,
    )

    @app.before_request
    def reject_foreign_origins():
        """Defence in depth: browsers send Origin on cross-site writes, so refuse unknown ones."""
        if request.method in SAFE_METHODS or not request.path.startswith("/api/"):
            return None
        origin = request.headers.get("Origin")
        if origin is not None and origin not in allowed_origins:
            return ok(
                {
                    "error": "This origin is not allowed to call the API.",
                    "code": "origin_not_allowed",
                },
                403,
            )
        return None

    @app.after_request
    def never_cache_api_responses(response):
        if request.path.startswith("/api/"):
            # Streams also need no-transform, so no proxy compresses (and so buffers) them.
            stream = response.mimetype == "text/event-stream"
            response.headers["Cache-Control"] = "no-store, no-transform" if stream else "no-store"
        return response
