"""Scheduled housekeeping: expired sessions and stale rate-limit windows."""

import random
import sqlite3
import threading
import time

from db import get_db
from services.sessions import purge_expired_sessions

RATE_LIMIT_RETENTION_SECONDS = 2 * 86400


def purge_expired_data():
    """Remove expired sessions and old rate-limit windows. Returns (sessions, rate_limit_rows)."""
    sessions = purge_expired_sessions()
    db = get_db()
    cutoff = int(time.time()) - RATE_LIMIT_RETENTION_SECONDS
    cursor = db.execute("DELETE FROM rate_limits WHERE window_start < ?", (cutoff,))
    db.commit()
    return sessions, cursor.rowcount


def run_cleanup_once(app):
    """One cleanup pass inside its own app context. Never raises, so a failure cannot kill the loop."""
    with app.app_context():
        try:
            sessions, windows = purge_expired_data()
        except sqlite3.Error:
            app.logger.exception("Scheduled cleanup could not access the database.")
            return None
        if sessions or windows:
            app.logger.info(
                "Cleanup removed %s expired sessions, %s rate-limit rows.", sessions, windows
            )
        return sessions, windows


def start_cleanup_scheduler(app):
    """Run cleanup every FINORA_CLEANUP_INTERVAL_MINUTES in a daemon thread (0 disables it).

    Each gunicorn worker starts its own thread. That is harmless: the deletes are idempotent, and a
    small random offset keeps the workers from running at the same instant. An external cron job is
    not an option on a single-node SQLite deployment because it could not reach the database file.
    Returns the stop Event, or None when disabled or already running.
    """
    minutes = app.config["CLEANUP_INTERVAL_MINUTES"]
    if minutes <= 0 or "finora_cleanup" in app.extensions:
        return None
    stop = threading.Event()

    def next_delay():
        return minutes * 60 + random.uniform(0, 30)  # noqa: S311  (jitter, not security)

    def loop():
        while not stop.wait(next_delay()):
            run_cleanup_once(app)

    thread = threading.Thread(target=loop, name="finora-cleanup", daemon=True)
    thread.start()
    app.extensions["finora_cleanup"] = (thread, stop)
    return stop


def stop_cleanup_scheduler(app):
    entry = app.extensions.pop("finora_cleanup", None)
    if entry:
        thread, stop = entry
        stop.set()
        thread.join(timeout=5)
