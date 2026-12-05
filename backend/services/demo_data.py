"""The fictional demo dataset every user receives a private copy of."""

import json
from datetime import date, timedelta

from db import get_db
from services.categories import category_for_provider

MAX_BENEFICIARIES = 50


def _days_ago(days):
    return (date.today() - timedelta(days=days)).isoformat()


def _days_ahead(days):
    return (date.today() + timedelta(days=days)).isoformat()


ACCOUNTS = [
    {
        "id": "CHK-001",
        "name": "Everyday Checking",
        "type": "Checking",
        "balance": 12840.55,
        # Available = balance minus pending items (the $112.00 HealthPlus payment below).
        "available": 12728.55,
        "currency": "USD",
        "lastFour": "4821",
    },
    {
        "id": "SAV-002",
        "name": "Growth Savings",
        "type": "Savings",
        "balance": 24500.00,
        "available": 24500.00,
        "currency": "USD",
        "lastFour": "9137",
    },
]
# (id, days ago, description, category, amount, type, status). Dates are relative to "today" so
# the demo never looks stale. Every seeded row belongs to Everyday Checking (SEEDED_ACCOUNT_ID).
_TRANSACTION_ROWS = [
    ("TX-10482", 1, "Salary Deposit", "Income", 3250, "credit", "Completed"),
    ("TX-10481", 2, "FreshMart Groceries", "Groceries", -86.42, "debit", "Completed"),
    # Bill payments take their provider's one category (services/categories.py).
    (
        "TX-10480",
        3,
        "Metro Energy",
        category_for_provider("Metro Energy"),
        -124.80,
        "debit",
        "Completed",
    ),
    (
        "TX-10479",
        4,
        "CloudStream Internet",
        category_for_provider("CloudStream Internet"),
        -59.99,
        "debit",
        "Completed",
    ),
    ("TX-10478", 5, "Northside Cafe", "Dining", -18.50, "debit", "Completed"),
    ("TX-10477", 6, "Transfer from Savings", "Transfer", 500, "credit", "Completed"),
    ("TX-10476", 7, "RideNow", "Transport", -24.25, "debit", "Completed"),
    (
        "TX-10475",
        8,
        "HealthPlus Insurance",
        category_for_provider("HealthPlus Insurance"),
        -112.00,
        "debit",
        "Pending",
    ),
    ("TX-10474", 9, "Green Market", "Groceries", -64.17, "debit", "Completed"),
    (
        "TX-10473",
        10,
        "Bright Mobile",
        category_for_provider("Bright Mobile"),
        -42.00,
        "debit",
        "Completed",
    ),
]
SEEDED_ACCOUNT_ID = "CHK-001"
BENEFICIARIES = [
    {"id": "ben-1", "name": "Ava Johnson", "bank": "Northstar Bank", "account": "••7732"},
    {"id": "ben-2", "name": "Liam Chen", "bank": "Finora Bank", "account": "••2914"},
    {"id": "ben-3", "name": "Olivia Smith", "bank": "Union Credit", "account": "••6408"},
]
CARDS = [
    {
        "id": "card-1",
        "name": "Finora Platinum",
        "number": "5308",
        "expiry": "08/29",
        "status": "Active",
        "frozen": False,
        "limit": 8000,
        "spent": 1840.25,
    },
    {
        "id": "card-2",
        "name": "Finora Everyday",
        # Last four digits are unique across accounts, cards and beneficiaries, so a "••xxxx"
        # label always points at one thing (test_demo_data_unique_last_four).
        "number": "2650",
        "expiry": "03/28",
        "status": "Active",
        "frozen": False,
        "limit": 4000,
        "spent": 920.40,
    },
]
NOTIFICATIONS = [
    {
        "id": "n1",
        "title": "Security check complete",
        "message": "Your recent sign-in was verified.",
        "time": "10 min ago",
        "read": False,
    },
    {
        "id": "n2",
        "title": "Bill payment due soon",
        "message": "Your Metro Energy payment is coming up soon.",
        "time": "2 hrs ago",
        "read": False,
    },
    {
        "id": "n3",
        "title": "Transfer completed",
        "message": "Your transfer to Ava Johnson was completed.",
        "time": "Yesterday",
        "read": True,
    },
]
# (id, provider, amount, due in days). The category comes from the provider, so an upcoming bill
# and that provider's payments in Activity always share one name.
_BILL_ROWS = [
    ("bill-1", "Metro Energy", 124.80, 3),
    ("bill-2", "CloudStream Internet", 59.99, 7),
    ("bill-3", "HealthPlus Insurance", 112.00, 12),
]


def build_resources():
    """Fresh copy of the fictional demo dataset with dates relative to today."""
    return {
        "accounts": [dict(item) for item in ACCOUNTS],
        "transactions": [
            {
                "id": transaction_id,
                "date": _days_ago(days),
                "description": description,
                "category": category,
                "amount": amount,
                "type": kind,
                "status": status,
                "accountId": SEEDED_ACCOUNT_ID,
            }
            for transaction_id, days, description, category, amount, kind, status in _TRANSACTION_ROWS
        ],
        "beneficiaries": [dict(item) for item in BENEFICIARIES],
        "cards": [dict(item) for item in CARDS],
        "notifications": [dict(item) for item in NOTIFICATIONS],
        "bills": [
            {
                "id": bill_id,
                "provider": provider,
                "category": category_for_provider(provider),
                "amount": amount,
                "dueDate": _days_ahead(days),
                "status": "Pending",
            }
            for bill_id, provider, amount, days in _BILL_ROWS
        ],
    }


# Module-level snapshot used only for counting records; seeding always calls build_resources().
RESOURCES = build_resources()


def seed_demo_banking_data(user_id):
    """Copy only resources already owned by this user into the chatbot data store."""
    db = get_db()
    for resource_type, records in build_resources().items():
        for record in records:
            owned = db.execute(
                "SELECT 1 FROM resource_ownership WHERE user_id=? AND resource_type=? AND resource_id=?",
                (user_id, resource_type, record["id"]),
            ).fetchone()
            if owned:
                db.execute(
                    "INSERT OR IGNORE INTO demo_banking_data(user_id,resource_type,resource_id,data_json) "
                    "VALUES(?,?,?,?)",
                    (
                        user_id,
                        resource_type,
                        record["id"],
                        json.dumps(record, separators=(",", ":")),
                    ),
                )


def grant_demo_resources(user_id):
    """Give one user ownership of, and a private stored copy of, the fictional demo dataset."""
    db = get_db()
    for resource_type, records in build_resources().items():
        db.executemany(
            "INSERT OR IGNORE INTO resource_ownership(user_id,resource_type,resource_id) VALUES(?,?,?)",
            [(user_id, resource_type, item["id"]) for item in records],
        )
    seed_demo_banking_data(user_id)


def backfill_demo_data():
    """Give every user who is missing demo rows their dataset. Safe to repeat: inserts are idempotent.

    Covers databases created when only the first user received data.
    """
    db = get_db()
    total = sum(len(records) for records in RESOURCES.values())
    incomplete = db.execute(
        "SELECT u.id FROM users u WHERE "
        "(SELECT COUNT(*) FROM resource_ownership o WHERE o.user_id=u.id) < ? OR "
        "(SELECT COUNT(*) FROM demo_banking_data d WHERE d.user_id=u.id) < ?",
        (total, total),
    ).fetchall()
    for user in incomplete:
        grant_demo_resources(user["id"])
    db.commit()
