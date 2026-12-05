"""One spending category per bill provider, the same on every screen."""

import json
import os
import re
import sqlite3
import tempfile
import unittest
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy.engine import URL

import app as finora
from app import app
from db import BACKEND_DIR, run_migrations
from services.categories import (
    BILL_PROVIDER_CATEGORIES,
    OTHER_BILL_CATEGORY,
    RETIRED_CATEGORIES,
    category_for_provider,
    provider_of_description,
)
from services.demo_data import build_resources

FRONTEND_PROVIDERS = Path(__file__).resolve().parent.parent / "frontend/src/data/billProviders.js"
ENTRY = re.compile(r"provider:\s*'([^']+)',\s*category:\s*'([^']+)'")


class CategoryListTests(unittest.TestCase):
    def test_frontend_and_backend_lists_match(self):
        """The Bill payments screen and the stored payments use the same names."""
        frontend = dict(ENTRY.findall(FRONTEND_PROVIDERS.read_text(encoding="utf-8")))
        self.assertEqual(frontend, BILL_PROVIDER_CATEGORIES)

    def test_no_vague_category_names(self):
        for category in [*BILL_PROVIDER_CATEGORIES.values(), OTHER_BILL_CATEGORY]:
            self.assertNotIn(category, RETIRED_CATEGORIES)

    def test_lookup_ignores_case_spacing_and_the_bill_suffix(self):
        self.assertEqual(category_for_provider("  metro   ENERGY "), "Electricity")
        self.assertEqual(category_for_provider("Unknown Power Co"), OTHER_BILL_CATEGORY)
        self.assertEqual(
            provider_of_description("CloudStream Internet bill"), "CloudStream Internet"
        )
        self.assertIsNone(provider_of_description("Transfer to Ava Johnson"))


class SeededDataTests(unittest.TestCase):
    def test_a_provider_has_one_category_in_activity_and_upcoming_payments(self):
        data = build_resources()
        seen = {}
        for transaction in data["transactions"]:
            provider = provider_of_description(transaction["description"])
            if provider:
                seen.setdefault(provider, set()).add(transaction["category"])
        for bill in data["bills"]:
            seen.setdefault(bill["provider"], set()).add(bill["category"])
        for provider, categories in seen.items():
            self.assertEqual(categories, {BILL_PROVIDER_CATEGORIES[provider]}, provider)

    def test_no_seeded_record_uses_a_retired_name(self):
        data = build_resources()
        for record in data["transactions"] + data["bills"]:
            self.assertNotIn(record["category"], RETIRED_CATEGORIES, record)


class BillPaymentCategoryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        app.config.update(TESTING=True, DATABASE=os.path.join(self.temp.name, "cat.sqlite3"))
        with app.app_context():
            finora.init_db()
        self.client = app.test_client()
        response = self.client.post(
            "/api/auth/register",
            json={"name": "Cat Demo", "email": "cat@example.test", "password": "test-password-123"},
        )
        self.assertEqual(response.status_code, 201)
        self.headers = {"Authorization": f"Bearer {response.get_json()['token']}"}

    def tearDown(self):
        self.temp.cleanup()

    def pay(self, provider):
        response = self.client.post(
            "/api/bill-payments",
            json={
                "provider": provider,
                "customer": "CUS-1",
                "amount": 5,
                "sourceAccount": "CHK-001",
            },
            headers=self.headers,
        )
        self.assertEqual(response.status_code, 201, response.get_json())
        return response.get_json()["transaction"]

    def test_a_new_payment_gets_its_providers_category(self):
        self.assertEqual(self.pay("Metro Energy")["category"], "Electricity")
        self.assertEqual(self.pay("Bright Mobile")["category"], "Mobile")

    def test_an_unknown_provider_is_not_filed_under_bills(self):
        self.assertEqual(self.pay("Demo Utilities")["category"], OTHER_BILL_CATEGORY)


class MigrationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.path = os.path.join(self.temp.name, "old.sqlite3")
        self.config = Config(str(BACKEND_DIR / "alembic.ini"))
        self.config.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
        self.config.attributes["database_url"] = URL.create("sqlite", database=self.path)
        self.config.attributes["configure_logger"] = False

    def tearDown(self):
        self.temp.cleanup()

    def stored(self):
        with sqlite3.connect(self.path) as db:
            return {
                rid: json.loads(data)["category"]
                for rid, data in db.execute("SELECT resource_id, data_json FROM demo_banking_data")
            }

    def test_old_names_in_stored_data_are_renamed(self):
        command.upgrade(self.config, "0001")
        old = {
            ("transactions", "TX-1"): {"description": "Metro Energy", "category": "Utilities"},
            ("transactions", "TX-2"): {
                "description": "CloudStream Internet bill",
                "category": "Bills",
            },
            ("transactions", "TX-3"): {"description": "Demo Utilities bill", "category": "Bills"},
            ("transactions", "TX-4"): {
                "description": "FreshMart Groceries",
                "category": "Groceries",
            },
            ("bills", "bill-1"): {"provider": "Metro Energy", "category": "Electricity"},
        }
        with sqlite3.connect(self.path) as db:
            db.execute(
                "INSERT INTO users(id,name,email,password_hash,created_at) VALUES(1,'a','a@x','x','t')"
            )
            for (kind, rid), record in old.items():
                db.execute(
                    "INSERT INTO demo_banking_data(user_id,resource_type,resource_id,data_json) "
                    "VALUES(1,?,?,?)",
                    (kind, rid, json.dumps({"id": rid, **record})),
                )
        run_migrations(self.path)
        expected = {
            "TX-1": "Electricity",
            "TX-2": "Internet",
            "TX-3": OTHER_BILL_CATEGORY,
            "TX-4": "Groceries",
            "bill-1": "Electricity",
        }
        self.assertEqual(self.stored(), expected)
        run_migrations(self.path)  # idempotent
        self.assertEqual(self.stored(), expected)


if __name__ == "__main__":
    unittest.main()
