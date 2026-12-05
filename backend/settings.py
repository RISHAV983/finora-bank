"""Configuration, read from environment variables once when the app is created."""

import os
from pathlib import Path

BACKEND_DIR = Path(__file__).parent


def int_env(name, default, minimum=1):
    try:
        return max(int(os.getenv(name, str(default))), minimum)
    except ValueError:
        return default


def bool_env(name, default):
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def database_path():
    setting = os.getenv("FINORA_DATABASE_PATH", "")
    if not setting:
        return BACKEND_DIR / "finora.sqlite3"
    path = Path(setting)
    return path if path.is_absolute() else BACKEND_DIR / path


def load_settings(app):
    """Copy environment configuration onto app.config. Tests override these keys afterwards."""
    app.config["MAX_CONTENT_LENGTH"] = 32 * 1024
    app.config["DATABASE"] = str(database_path())
    app.config["SESSION_HOURS"] = int_env("FINORA_SESSION_HOURS", 12)

    # Browsers authenticate with an HttpOnly cookie. "Bearer" mode exists for scripts and the test
    # suites (token returned in the sign-in body, Authorization header accepted). Production turns
    # it off so a session token is never readable by JavaScript, not even from a sign-in response.
    app.config["ALLOW_BEARER_AUTH"] = bool_env("FINORA_ALLOW_BEARER_AUTH", True)
    # Chromium and Firefox accept Secure cookies on http://localhost. Safari does not: set
    # FINORA_COOKIE_SECURE=0 only for plain-HTTP local development in Safari.
    app.config["COOKIE_SECURE"] = bool_env("FINORA_COOKIE_SECURE", True)

    # Rate limits are fixed windows counted in SQLite, so every gunicorn worker shares them.
    app.config.update(
        RATE_LIMIT_REGISTER_PER_HOUR=int_env("FINORA_REGISTER_LIMIT", 5),  # per client IP
        RATE_LIMIT_LOGIN_PER_IP=int_env("FINORA_LOGIN_IP_LIMIT", 30),  # per client IP / 15 min
        RATE_LIMIT_LOGIN_PER_ACCOUNT=int_env("FINORA_LOGIN_ACCOUNT_LIMIT", 10),  # per IP+email
        RATE_LIMIT_CHAT_PER_MINUTE=int_env("FINORA_CHAT_PER_MINUTE", 10),  # per user
        RATE_LIMIT_CHAT_PER_DAY=int_env("FINORA_CHAT_PER_DAY", 100),  # per user, UTC day
    )
    # Only trust X-Forwarded-For when told how many proxies sit in front of the app, otherwise a
    # client could spoof its IP and bypass the per-IP limits.
    app.config["TRUSTED_PROXY_HOPS"] = int_env("FINORA_TRUSTED_PROXY_HOPS", 0, minimum=0)
    # Local development: `npm start` serves on port 3000 and `npm run dev` (used by the e2e tests)
    # on 5173, so both are allowed by default. Deployed sites must set CORS_ORIGINS.
    origins = os.getenv(
        "CORS_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173",
    )
    app.config["ALLOWED_ORIGINS"] = [item.strip() for item in origins.split(",") if item.strip()]
    # How often expired sessions are deleted in the background. 0 disables the scheduler.
    app.config["CLEANUP_INTERVAL_MINUTES"] = int_env(
        "FINORA_CLEANUP_INTERVAL_MINUTES", 60, minimum=0
    )
