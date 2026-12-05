"""SQLite connection handling and schema migrations."""

import sqlite3
import time
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path

try:  # Linux and macOS (gunicorn, Docker, Render)
    import fcntl
except ImportError:  # Windows development machines
    fcntl = None
    import msvcrt

from alembic import command
from alembic.config import Config
from flask import current_app, g
from sqlalchemy.engine import URL
from sqlalchemy.exc import IntegrityError, OperationalError

from settings import BACKEND_DIR


def get_db():
    """One connection per request, created lazily and closed when the request ends."""
    if "db" not in g:
        path = current_app.config["DATABASE"]
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        g.db = sqlite3.connect(path, timeout=10)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
        g.db.execute("PRAGMA busy_timeout = 10000")
    return g.db


def close_db(_error=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def utc_now():
    return datetime.now(UTC).isoformat(timespec="microseconds")


MIGRATION_ATTEMPTS = 5


@contextmanager
def migration_lock(database_path):
    """Only one process migrates a database at a time.

    Several gunicorn workers boot together and each calls run_migrations(). With more than one
    revision, a worker that read "at 0001" could otherwise re-apply 0001 after another worker had
    already reached 0002, leaving both rows in alembic_version. The others wait here, then find
    the database up to date and do nothing. The lock file sits next to the database.
    """
    lock_path = Path(f"{database_path}.migrate.lock")
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    with open(lock_path, "a+b") as handle:
        if fcntl:
            fcntl.flock(handle, fcntl.LOCK_EX)
        else:
            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_LOCK, 1)
        try:
            yield
        finally:
            if fcntl:
                fcntl.flock(handle, fcntl.LOCK_UN)
            else:
                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)


def run_migrations(database_path):
    """Bring the database up to the latest Alembic revision.

    Safe on an empty file, on an up-to-date database, and on a database created before Alembic was
    introduced (revision 0001 only creates what is missing).

    Several gunicorn workers start at once and each runs this. migration_lock() lets one migrate
    while the others wait; every revision is also idempotent, and a rare lock timeout is retried.
    """
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    config.attributes["database_url"] = URL.create("sqlite", database=str(database_path))
    config.attributes["configure_logger"] = False  # keep the application's logging untouched
    for attempt in range(1, MIGRATION_ATTEMPTS + 1):
        try:
            with migration_lock(database_path):
                command.upgrade(config, "head")
            return
        except (IntegrityError, OperationalError):
            if attempt == MIGRATION_ATTEMPTS:
                raise
            time.sleep(0.05 * attempt)
