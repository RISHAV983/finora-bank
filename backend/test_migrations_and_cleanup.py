import multiprocessing
import os
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest
from datetime import UTC, datetime, timedelta
from unittest.mock import patch

from alembic import command
from alembic.config import Config
from sqlalchemy.engine import URL

import app as finora
from app import app
from db import run_migrations
from services import maintenance
from settings import BACKEND_DIR

EXPECTED_TABLES = {
    "users",
    "auth_sessions",
    "resource_ownership",
    "conversations",
    "messages",
    "demo_banking_data",
    "rate_limits",
    "alembic_version",
}
PAST = "2000-01-01T00:00:00+00:00"
FUTURE = (datetime.now(UTC) + timedelta(hours=5)).isoformat()


def _boot_worker(path, barrier, results):
    barrier.wait()
    try:
        run_migrations(path)
        results.put("ok")
    except Exception as error:  # noqa: BLE001  (reported to the parent test)
        results.put(repr(error))


def table_names(path):
    with sqlite3.connect(path) as connection:
        rows = connection.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
    return {name for (name,) in rows if not name.startswith("sqlite_")}


def alembic_config(path):
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    config.attributes["database_url"] = URL.create("sqlite", database=path)
    config.attributes["configure_logger"] = False
    return config


class MigrationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = os.path.join(self.temp.name, "migrate.sqlite3")

    def tearDown(self):
        self.temp.cleanup()

    def test_a_new_database_gets_every_table_and_the_current_revision(self):
        run_migrations(self.path)
        self.assertEqual(table_names(self.path), EXPECTED_TABLES)
        with sqlite3.connect(self.path) as connection:
            self.assertEqual(
                connection.execute("SELECT version_num FROM alembic_version").fetchone(), ("0002",)
            )

    def test_running_migrations_twice_is_harmless(self):
        run_migrations(self.path)
        run_migrations(self.path)
        self.assertEqual(table_names(self.path), EXPECTED_TABLES)

    def test_a_database_created_before_alembic_is_adopted_without_losing_data(self):
        with sqlite3.connect(self.path) as connection:
            connection.execute(
                "CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, "
                "email TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL, created_at TEXT NOT NULL)"
            )
            connection.execute(
                "INSERT INTO users(name,email,password_hash,created_at) VALUES('Old','old@example.com','x','t')"
            )
        run_migrations(self.path)
        self.assertEqual(table_names(self.path), EXPECTED_TABLES)
        with sqlite3.connect(self.path) as connection:
            self.assertEqual(
                connection.execute("SELECT email FROM users").fetchall(), [("old@example.com",)]
            )

    def test_workers_starting_at_the_same_time_can_all_migrate_a_new_database(self):
        # Regression: two gunicorn workers booting together used to crash on alembic_version.
        # Real processes, like gunicorn workers: Alembic's context is global to a process, so
        # threads would test Alembic's thread safety instead of the race.
        context = multiprocessing.get_context("fork")
        barrier = context.Barrier(6)
        results = context.Queue()
        workers = [
            context.Process(target=_boot_worker, args=(self.path, barrier, results))
            for _ in range(6)
        ]
        for worker in workers:
            worker.start()
        outcomes = [results.get(timeout=120) for _ in workers]
        for worker in workers:
            worker.join(timeout=30)
        self.assertEqual(outcomes, ["ok"] * 6)
        self.assertEqual(table_names(self.path), EXPECTED_TABLES)

    def test_downgrade_then_upgrade_round_trips(self):
        run_migrations(self.path)
        command.downgrade(alembic_config(self.path), "base")
        self.assertEqual(table_names(self.path), {"alembic_version"})
        command.upgrade(alembic_config(self.path), "head")
        self.assertEqual(table_names(self.path), EXPECTED_TABLES)

    def test_the_alembic_command_line_works_with_the_app_database_setting(self):
        env = {**os.environ, "FINORA_DATABASE_PATH": self.path}
        result = subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"],
            cwd=BACKEND_DIR,
            env=env,
            capture_output=True,
            text=True,
            timeout=60,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(table_names(self.path), EXPECTED_TABLES)

    def test_init_db_applies_migrations_and_backfills_demo_data(self):
        app.config.update(TESTING=True, DATABASE=self.path)
        with app.app_context():
            finora.init_db()
            db = finora.get_db()
            db.execute(
                "INSERT INTO users(name,email,password_hash,created_at) VALUES('U','u@example.com','x','t')"
            )
            db.commit()
            finora.init_db()
            count = db.execute("SELECT COUNT(*) FROM demo_banking_data").fetchone()[0]
        self.assertEqual(count, sum(len(items) for items in finora.RESOURCES.values()))


class CleanupTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.saved_interval = app.config["CLEANUP_INTERVAL_MINUTES"]
        app.config.update(TESTING=True, DATABASE=os.path.join(self.temp.name, "cleanup.sqlite3"))
        with app.app_context():
            finora.init_db()
            db = finora.get_db()
            db.execute(
                "INSERT INTO users(name,email,password_hash,created_at) VALUES('U','u@example.com','x','t')"
            )
            for digest, expires in (("old-1", PAST), ("old-2", PAST), ("live", FUTURE)):
                db.execute(
                    "INSERT INTO auth_sessions(token_hash,user_id,expires_at,created_at) VALUES(?,1,?,'t')",
                    (digest, expires),
                )
            now = int(time.time())
            db.execute("INSERT INTO rate_limits VALUES('stale', ?, 1)", (now - 3 * 86400,))
            db.execute("INSERT INTO rate_limits VALUES('fresh', ?, 1)", (now,))
            db.commit()

    def tearDown(self):
        maintenance.stop_cleanup_scheduler(app)
        app.config["CLEANUP_INTERVAL_MINUTES"] = self.saved_interval
        self.temp.cleanup()

    def sessions(self):
        with app.app_context():
            rows = (
                finora.get_db()
                .execute("SELECT token_hash FROM auth_sessions ORDER BY 1")
                .fetchall()
            )
        return [row[0] for row in rows]

    def test_expired_sessions_are_deleted_and_live_ones_kept(self):
        with app.app_context():
            self.assertEqual(maintenance.purge_expired_data()[0], 2)
        self.assertEqual(self.sessions(), ["live"])

    def test_stale_rate_limit_windows_are_deleted_and_current_ones_kept(self):
        with app.app_context():
            self.assertEqual(maintenance.purge_expired_data()[1], 1)
            buckets = [r[0] for r in finora.get_db().execute("SELECT bucket FROM rate_limits")]
        self.assertEqual(buckets, ["fresh"])

    def test_cleanup_is_repeatable(self):
        with app.app_context():
            maintenance.purge_expired_data()
            self.assertEqual(maintenance.purge_expired_data(), (0, 0))

    def test_the_flask_cleanup_command_reports_what_it_removed(self):
        result = app.test_cli_runner().invoke(args=["cleanup"])
        self.assertEqual(result.exit_code, 0, result.output)
        self.assertIn("Removed 2 expired sessions", result.output)
        self.assertEqual(self.sessions(), ["live"])

    def test_a_failing_pass_is_logged_and_does_not_raise(self):
        with patch.object(
            maintenance, "purge_expired_data", side_effect=sqlite3.OperationalError("locked")
        ):
            with self.assertLogs(app.logger, level="ERROR"):
                self.assertIsNone(maintenance.run_cleanup_once(app))

    def test_the_scheduler_runs_in_the_background_and_stops_cleanly(self):
        app.config["CLEANUP_INTERVAL_MINUTES"] = 0.0005  # ~30 ms, so the test does not wait
        with patch.object(maintenance.random, "uniform", return_value=0):
            with patch.object(maintenance, "run_cleanup_once") as run_once:
                stop = maintenance.start_cleanup_scheduler(app)
                deadline = time.time() + 5
                while not run_once.called and time.time() < deadline:
                    time.sleep(0.01)
                maintenance.stop_cleanup_scheduler(app)
        self.assertIsNotNone(stop)
        self.assertTrue(run_once.called)
        self.assertTrue(stop.is_set())
        self.assertNotIn("finora_cleanup", app.extensions)

    def test_the_scheduler_starts_only_once_and_can_be_disabled(self):
        app.config["CLEANUP_INTERVAL_MINUTES"] = 0
        self.assertIsNone(maintenance.start_cleanup_scheduler(app))
        app.config["CLEANUP_INTERVAL_MINUTES"] = 60
        self.assertIsNotNone(maintenance.start_cleanup_scheduler(app))
        self.assertIsNone(maintenance.start_cleanup_scheduler(app))


if __name__ == "__main__":
    unittest.main()
