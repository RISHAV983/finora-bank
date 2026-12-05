"""Finora demo API. Banking actions remain fictional and simulated.

Layout:
    settings.py      environment configuration
    db.py            SQLite connection + Alembic migration runner
    security.py      cookie/Bearer auth, CSRF, CORS, security headers
    blueprints/      HTTP routes: auth, banking, chat
    services/        business logic and data access (no routing)
    migrations/      Alembic revisions
"""

import json  # noqa: F401  (re-exported for the test suite)
import os
import sqlite3
from datetime import date, timedelta  # noqa: F401  (re-exported for the test suite)
from pathlib import Path

import click
from flask import Flask, current_app
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import check_password_hash  # noqa: F401  (re-exported for the test suite)

from blueprints.auth import bp as auth_blueprint
from blueprints.banking import bp as banking_blueprint
from blueprints.chat import bp as chat_blueprint
from db import close_db, get_db, run_migrations, utc_now  # noqa: F401
from llm_service import generate_reply as generate_llm_reply
from llm_service import llm_status, load_env
from llm_service import stream_reply as stream_llm_reply
from responses import ok
from security import init_security
from services.chat_context import get_user_demo_context
from services.demo_data import MAX_BENEFICIARIES, RESOURCES, backfill_demo_data
from services.maintenance import purge_expired_data, start_cleanup_scheduler
from services.rate_limit import hit_rate_limit
from services.sessions import token_digest
from settings import load_settings


def init_db():
    """Migrate the schema to the latest revision, then give any user missing demo rows their data."""
    run_migrations(current_app.config["DATABASE"])
    backfill_demo_data()


def create_app():
    load_env(Path(__file__).with_name(".env"))
    flask_app = Flask(__name__)
    load_settings(flask_app)

    hops = flask_app.config["TRUSTED_PROXY_HOPS"]
    if hops:
        flask_app.wsgi_app = ProxyFix(flask_app.wsgi_app, x_for=hops)

    flask_app.teardown_appcontext(close_db)
    init_security(flask_app)
    flask_app.register_blueprint(auth_blueprint)
    flask_app.register_blueprint(banking_blueprint)
    flask_app.register_blueprint(chat_blueprint)
    register_system_routes(flask_app)
    register_cli(flask_app)
    return flask_app


def register_system_routes(flask_app):
    @flask_app.get("/api/health")
    def health():
        try:
            get_db().execute("SELECT 1").fetchone()
        except sqlite3.DatabaseError:
            flask_app.logger.exception("Health check could not access the SQLite database.")
            return ok({"status": "unavailable", "demo": True}, 503)
        return ok({"status": "ok", "demo": True, "database": "ok", "llm": llm_status()})

    @flask_app.errorhandler(404)
    def not_found(_error):
        return ok({"error": "API endpoint not found. Check the method and URL."}, 404)

    @flask_app.errorhandler(405)
    def method_not_allowed(_error):
        return ok({"error": "Method not allowed for this API endpoint."}, 405)

    @flask_app.errorhandler(413)
    def payload_too_large(_error):
        return ok({"error": "Request body is too large for this demo API."}, 413)

    @flask_app.errorhandler(500)
    def internal_error(_error):
        flask_app.logger.exception("Unhandled demo API error")
        return ok({"error": "Unexpected server error. Please try again."}, 500)


def register_cli(flask_app):
    @flask_app.cli.command("cleanup")
    def cleanup_command():
        """Delete expired sessions and stale rate-limit windows once."""
        sessions, windows = purge_expired_data()
        click.echo(f"Removed {sessions} expired sessions and {windows} rate-limit rows.")

    @flask_app.cli.command("migrate")
    def migrate_command():
        """Apply database migrations (same as `alembic upgrade head`)."""
        init_db()
        click.echo("Database is up to date.")


app = create_app()

with app.app_context():
    init_db()
    purge_expired_data()
start_cleanup_scheduler(app)

# Names the existing test suite imports from this module (`import app as finora`) or patches.
# Keep them importable from here, even though the code now lives in the modules above.
__all__ = [
    "MAX_BENEFICIARIES",
    "RESOURCES",
    "app",
    "check_password_hash",
    "create_app",
    "date",
    "generate_llm_reply",
    "get_db",
    "get_user_demo_context",
    "hit_rate_limit",
    "init_db",
    "json",
    "stream_llm_reply",
    "timedelta",
    "token_digest",
    "utc_now",
]

if __name__ == "__main__":
    app.run(
        host=os.getenv("FLASK_HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "5000")),
        debug=False,
    )
