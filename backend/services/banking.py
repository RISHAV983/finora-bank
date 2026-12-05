"""Banking reads and (simulated) writes for the signed-in user. No Flask routing lives here."""

import json
import re
from datetime import date
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from uuid import uuid4

from flask import g

from db import get_db
from services.demo_data import MAX_BENEFICIARIES

INSUFFICIENT_FUNDS = "Amount exceeds the available demo balance."


def owns_resource(resource_type, resource_id):
    row = (
        get_db()
        .execute(
            "SELECT 1 FROM resource_ownership WHERE user_id=? AND resource_type=? AND resource_id=?",
            (g.current_user["id"], resource_type, str(resource_id)),
        )
        .fetchone()
    )
    return row is not None


def owned_records(resource_type):
    """The authenticated user's own records of one type.

    Most types keep insertion order. Transactions are newest first so a transfer made a moment ago
    is the first thing every screen (and the chatbot) shows.
    """
    order = "d.rowid"
    if resource_type == "transactions":
        order = "json_extract(d.data_json,'$.date') DESC, d.rowid DESC"
    # `order` is one of two constants chosen above, never user input.
    rows = (
        get_db()
        .execute(
            "SELECT d.data_json FROM demo_banking_data d "  # noqa: S608  (ORDER BY is one of two constants)
            "JOIN resource_ownership o ON o.user_id=d.user_id "
            "AND o.resource_type=d.resource_type AND o.resource_id=d.resource_id "
            f"WHERE d.user_id=? AND d.resource_type=? ORDER BY {order}",
            (g.current_user["id"], resource_type),
        )
        .fetchall()
    )
    return [normalise_record(resource_type, json.loads(row["data_json"])) for row in rows]


def normalise_record(resource_type, record):
    """Backfill fields that rows created before they existed do not have."""
    if resource_type == "cards" and "frozen" not in record:
        record["frozen"] = record.get("status") == "Frozen"
    return record


def owned_record(resource_type, resource_id):
    for record in owned_records(resource_type):
        if record["id"] == resource_id:
            return record
    return None


def validate_amount(payload):
    """A positive amount of at most 1,000,000 with no more than two decimals, else None."""
    raw_amount = payload.get("amount")
    if isinstance(raw_amount, bool) or raw_amount is None:
        return None
    try:
        amount = Decimal(str(raw_amount).strip())
    except (InvalidOperation, ValueError, AttributeError):
        return None
    if not amount.is_finite() or amount <= 0 or amount > Decimal("1000000"):
        return None
    try:
        rounded = amount.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    except InvalidOperation:
        return None
    return float(rounded) if amount == rounded else None


def demo_reference(kind):
    return f"DEMO-{date.today():%Y%m%d}-{kind}-{uuid4().hex[:8].upper()}"


def validate_beneficiary(payload):
    """Return (record_fields, error). Only a masked last-four suffix is ever accepted."""
    name, bank, last_four = payload.get("name"), payload.get("bank"), payload.get("lastFour")
    if not all(isinstance(value, str) for value in (name, bank, last_four)):
        return None, "Name, bank and the last four digits are required."
    name, bank, last_four = name.strip(), bank.strip(), last_four.strip()
    if not 2 <= len(name) <= 80:
        return None, "Enter a name between 2 and 80 characters."
    if not 2 <= len(bank) <= 80:
        return None, "Enter a bank name between 2 and 80 characters."
    if not re.fullmatch(r"[0-9]{4}", last_four):
        return None, "Enter only the last four digits of the demo account."
    return {"name": name, "bank": bank, "account": f"••{last_four}"}, None


def add_beneficiary(fields):
    """Store a new beneficiary for the current user. Returns (record, error)."""
    db = get_db()
    user_id = g.current_user["id"]
    count = db.execute(
        "SELECT COUNT(*) FROM resource_ownership WHERE user_id=? AND resource_type='beneficiaries'",
        (user_id,),
    ).fetchone()[0]
    if count >= MAX_BENEFICIARIES:
        return None, f"You can save up to {MAX_BENEFICIARIES} demo beneficiaries."
    record = {"id": f"ben-{uuid4().hex[:8]}", **fields}
    db.execute(
        "INSERT INTO resource_ownership(user_id,resource_type,resource_id) VALUES(?,?,?)",
        (user_id, "beneficiaries", record["id"]),
    )
    db.execute(
        "INSERT INTO demo_banking_data(user_id,resource_type,resource_id,data_json) VALUES(?,?,?,?)",
        (user_id, "beneficiaries", record["id"], json.dumps(record, separators=(",", ":"))),
    )
    db.commit()
    return record, None


def replace_beneficiary(beneficiary_id, fields):
    """Overwrite an owned beneficiary. Returns the record, or None if it is not the user's."""
    record = {"id": beneficiary_id, **fields}
    db = get_db()
    cursor = db.execute(
        "UPDATE demo_banking_data SET data_json=? "
        "WHERE user_id=? AND resource_type='beneficiaries' AND resource_id=?",
        (json.dumps(record, separators=(",", ":")), g.current_user["id"], beneficiary_id),
    )
    db.commit()
    return record if cursor.rowcount else None


def set_json_field(resource_type, resource_id, assignments):
    """Atomically set JSON fields on one of the current user's records.

    assignments maps a JSON path such as "$.frozen" to a Python value (bool or str).
    """
    paths = []
    values = []
    for path, value in assignments.items():
        # Paths are interpolated into the SQL text, so only plain "$.field" names are allowed.
        if not re.fullmatch(r"\$\.[A-Za-z_][A-Za-z0-9_]*", path):
            raise ValueError(f"Unsafe JSON path: {path!r}")
        paths.append(f"'{path}',json(?)")
        values.append(json.dumps(value))
    db = get_db()
    # Paths were validated against a strict pattern above; values are bound parameters.
    db.execute(
        f"UPDATE demo_banking_data SET data_json=json_set(data_json,{','.join(paths)}) "  # noqa: S608  (paths validated by regex, values bound)
        "WHERE user_id=? AND resource_type=? AND resource_id=?",
        (*values, g.current_user["id"], resource_type, resource_id),
    )
    db.commit()
    return owned_record(resource_type, resource_id)


def post_simulated_debit(account_id, amount, description, category, reference):
    """Debit one owned demo account and record the transaction, all in one database transaction.

    The balance check and the update are a single SQL statement, so two requests handled by
    different gunicorn workers can never both spend the same money. Returns the new transaction
    record, or None when the account cannot cover the amount (nothing is written then).
    """
    db = get_db()
    user_id = g.current_user["id"]
    cursor = db.execute(
        "UPDATE demo_banking_data SET data_json=json_set(data_json,"
        "'$.balance',round(json_extract(data_json,'$.balance')-?,2),"
        "'$.available',round(json_extract(data_json,'$.available')-?,2)) "
        "WHERE user_id=? AND resource_type='accounts' AND resource_id=? "
        "AND json_extract(data_json,'$.available')>=?",
        (amount, amount, user_id, account_id, amount),
    )
    if cursor.rowcount == 0:
        db.rollback()
        return None
    record = {
        "id": f"TX-DEMO-{uuid4().hex[:8].upper()}",
        "date": date.today().isoformat(),
        "description": description,
        "category": category,
        "amount": -amount,
        "type": "debit",
        "status": "Simulated",
        "reference": reference,
        "accountId": account_id,
    }
    db.execute(
        "INSERT INTO resource_ownership(user_id,resource_type,resource_id) VALUES(?,?,?)",
        (user_id, "transactions", record["id"]),
    )
    db.execute(
        "INSERT INTO demo_banking_data(user_id,resource_type,resource_id,data_json) VALUES(?,?,?,?)",
        (user_id, "transactions", record["id"], json.dumps(record, separators=(",", ":"))),
    )
    db.commit()
    return record
