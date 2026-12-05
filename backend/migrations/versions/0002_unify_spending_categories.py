"""Unify spending categories: one name per bill provider on every screen.

Stored demo data used "Utilities" and "Bills" for bill payments in Activity, while Upcoming
payments said "Electricity" and "Internet" for the same providers. This renames the stored
transactions and bills to the provider's one category (services/categories.py).

The mapping is copied here rather than imported, so this revision keeps doing the same thing even
if the app's list changes later. Idempotent: running it again changes nothing.

Revision ID: 0002
Revises: 0001
"""

import json

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

PROVIDER_CATEGORIES = {
    "metro energy": "Electricity",
    "cloudstream internet": "Internet",
    "bright mobile": "Mobile",
    "clearwater utilities": "Water",
    "healthplus insurance": "Insurance",
}
RETIRED = {"Bills", "Utilities"}
OTHER_BILL_CATEGORY = "Other bills"


def _provider_key(text):
    key = " ".join(str(text or "").split()).casefold()
    return key[: -len(" bill")] if key.endswith(" bill") else key


def _new_category(resource_type, record):
    if resource_type == "bills":
        return PROVIDER_CATEGORIES.get(_provider_key(record.get("provider")), OTHER_BILL_CATEGORY)
    known = PROVIDER_CATEGORIES.get(_provider_key(record.get("description")))
    if known:
        return known
    # A bill payment to a provider the app does not know: still not the vague "Bills".
    return OTHER_BILL_CATEGORY if record.get("category") in RETIRED else record.get("category")


def upgrade():
    connection = op.get_bind()
    rows = connection.execute(
        sa.text(
            "SELECT rowid, resource_type, data_json FROM demo_banking_data "
            "WHERE resource_type IN ('transactions', 'bills')"
        )
    ).fetchall()
    for rowid, resource_type, data_json in rows:
        try:
            record = json.loads(data_json)
        except (TypeError, ValueError):
            continue
        category = _new_category(resource_type, record)
        if category and category != record.get("category"):
            record["category"] = category
            connection.execute(
                sa.text("UPDATE demo_banking_data SET data_json=:data WHERE rowid=:rowid"),
                {"data": json.dumps(record, separators=(",", ":")), "rowid": rowid},
            )


def downgrade():
    # The old names were the problem; nothing to restore. The schema is unchanged.
    pass
