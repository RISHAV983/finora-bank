"""Builds the bounded, per-user banking context handed to the chatbot.

Every question receives the signed-in user's complete demo data. An earlier version picked
categories by keyword ("balance", "card", ...), which left everyday wordings such as "How much
money do I have?" or "What do I owe this month?" with no data at all. A demo user's records are
small (about 1,000 tokens), so sending all of them is simpler and makes every wording work.

The context stays bounded as the data grows: transfers and bill payments add transactions and
users can save more beneficiaries, so each list has a fixed cap and totals are computed over
every record, not just the ones sent.
"""

import json
from datetime import date, timedelta

from db import get_db

# Caps that keep the prompt small however much a user does in the demo.
MAX_CONTEXT_TRANSACTIONS = 30  # most recent first; totals still cover every transaction
MAX_CONTEXT_BENEFICIARIES = 50  # the app's own limit on saved beneficiaries
MAX_CONTEXT_NOTIFICATIONS = 20  # most recent first
SPENDING_DAYS = 30  # same window as the dashboard's "Total spending"

_CATEGORIES = ("accounts", "transactions", "beneficiaries", "cards", "bills", "notifications")


def get_user_demo_context(user_id, question=None):
    """Build the LLM context exclusively from the authenticated user's SQLite rows.

    ``question`` is accepted for compatibility with the chat route but no longer narrows the
    data: every question gets the same complete, capped snapshot.
    """
    rows = (
        get_db()
        .execute(
            "SELECT resource_type,data_json FROM demo_banking_data WHERE user_id=? "
            "ORDER BY resource_type,resource_id",
            (user_id,),
        )
        .fetchall()
    )
    records = {category: [] for category in _CATEGORIES}
    for row in rows:
        if row["resource_type"] in records:
            # The data is stored as JSON and decoded as data, never interpreted as SQL.
            records[row["resource_type"]].append(json.loads(row["data_json"]))

    context = {
        "demo_only": True,
        "today": date.today().isoformat(),
        "data_scope": "all demo records belonging only to the authenticated user",
    }
    _add_account_context(context, records["accounts"])
    _add_transaction_context(context, records["transactions"])
    context["beneficiaries"] = [
        {k: b.get(k) for k in ("name", "bank", "account")}
        for b in records["beneficiaries"][:MAX_CONTEXT_BENEFICIARIES]
    ]
    context["cards"] = [
        {
            "name": c.get("name"),
            "ending": c.get("number"),  # the stored value is already only the last four digits
            "status": c.get("status"),
            "frozen": bool(c.get("frozen", c.get("status") == "Frozen")),
            "limit": c.get("limit"),
            "spent": c.get("spent"),
        }
        for c in records["cards"]
    ]
    keys = ("provider", "category", "amount", "dueDate", "status")
    context["bills"] = [{k: b.get(k) for k in keys} for b in records["bills"]]
    keys = ("title", "message", "time", "read")
    context["notifications"] = [
        {k: n.get(k) for k in keys} for n in records["notifications"][:MAX_CONTEXT_NOTIFICATIONS]
    ]
    context["unread_notifications"] = sum(1 for n in records["notifications"] if not n.get("read"))
    return context


def _add_account_context(context, accounts):
    keys = ("name", "type", "balance", "available", "currency")
    context["accounts"] = [{k: a.get(k) for k in keys} for a in accounts]
    # Precomputed so the model quotes totals instead of adding floating-point numbers itself.
    context["account_totals"] = {
        "account_count": len(context["accounts"]),
        "total_balance": round(sum(float(a.get("balance") or 0) for a in context["accounts"]), 2),
        "total_available": round(
            sum(float(a.get("available") or 0) for a in context["accounts"]), 2
        ),
    }


def _add_transaction_context(context, transactions):
    ordered = sorted(
        transactions, key=lambda item: (item.get("date", ""), item.get("id", "")), reverse=True
    )
    keys = ("date", "description", "category", "amount", "type", "status")
    context["recent_transactions"] = [
        {k: t.get(k) for k in keys} for t in ordered[:MAX_CONTEXT_TRANSACTIONS]
    ]
    context["transaction_records_total"] = len(ordered)
    context["recent_transactions_note"] = (
        f"The {len(context['recent_transactions'])} most recent of {len(ordered)} transactions; "
        "totals below cover all of them."
    )
    context["all_time_debit_total"] = _debit_total(ordered)
    month = date.today().strftime("%Y-%m")
    this_month = [t for t in ordered if str(t.get("date", "")).startswith(month)]
    context["monthly_spending"] = {
        "period": month,
        "debit_total": _debit_total(this_month),
        "transaction_count": len(this_month),
        "payment_count": _payment_count(this_month),
        "has_records": bool(this_month),
    }
    # The same figure the dashboard shows as "Total spending": payments (money out) in the last
    # 30 days, pending ones included and counted separately.
    since = (date.today() - timedelta(days=SPENDING_DAYS)).isoformat()
    recent = [t for t in ordered if str(t.get("date", "")) >= since]
    context["last_30_days_spending"] = {
        "period": f"last {SPENDING_DAYS} days",
        "debit_total": _debit_total(recent),
        "payment_count": _payment_count(recent),
        "pending_payment_count": sum(
            1
            for t in recent
            if t.get("type") == "debit" and str(t.get("status", "")).lower() == "pending"
        ),
    }


def _payment_count(transactions):
    return sum(1 for t in transactions if t.get("type") == "debit")


def _debit_total(transactions):
    return round(
        sum(abs(float(t.get("amount", 0))) for t in transactions if t.get("type") == "debit"), 2
    )
