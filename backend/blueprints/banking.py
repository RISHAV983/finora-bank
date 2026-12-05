from flask import Blueprint

from responses import json_payload, ok
from security import require_auth
from services import banking
from services.categories import category_for_provider

bp = Blueprint("banking", __name__, url_prefix="/api")

AMOUNT_ERROR = "Enter an amount greater than 0 and no more than 1,000,000."


# -- read-only lists ---------------------------------------------------------------------------
@bp.get("/accounts")
@require_auth
def list_accounts():
    return ok(banking.owned_records("accounts"))


@bp.get("/transactions")
@require_auth
def list_transactions():
    return ok(banking.owned_records("transactions"))


@bp.get("/beneficiaries")
@require_auth
def list_beneficiaries():
    return ok(banking.owned_records("beneficiaries"))


@bp.get("/cards")
@require_auth
def list_cards():
    return ok(banking.owned_records("cards"))


@bp.get("/notifications")
@require_auth
def list_notifications():
    return ok(banking.owned_records("notifications"))


@bp.get("/bills")
@require_auth
def list_bills():
    return ok(banking.owned_records("bills"))


# -- cards and notifications -------------------------------------------------------------------
@bp.patch("/cards/<card_id>")
@require_auth
def update_card(card_id):
    frozen = json_payload().get("frozen")
    if not isinstance(frozen, bool):
        return ok({"error": 'Send {"frozen": true} or {"frozen": false}.'}, 400)
    if not banking.owns_resource("cards", card_id):
        return ok({"error": "Card not found."}, 404)
    card = banking.set_json_field(
        "cards", card_id, {"$.frozen": frozen, "$.status": "Frozen" if frozen else "Active"}
    )
    return ok(card)


@bp.patch("/notifications/<notification_id>")
@require_auth
def update_notification(notification_id):
    read = json_payload().get("read")
    if not isinstance(read, bool):
        return ok({"error": 'Send {"read": true} or {"read": false}.'}, 400)
    if not banking.owns_resource("notifications", notification_id):
        return ok({"error": "Notification not found."}, 404)
    return ok(banking.set_json_field("notifications", notification_id, {"$.read": read}))


# -- beneficiaries -----------------------------------------------------------------------------
@bp.post("/beneficiaries")
@require_auth
def create_beneficiary():
    fields, error = banking.validate_beneficiary(json_payload())
    if error:
        return ok({"error": error}, 400)
    record, error = banking.add_beneficiary(fields)
    if error:
        return ok({"error": error}, 400)
    return ok(record, 201)


@bp.put("/beneficiaries/<beneficiary_id>")
@require_auth
def update_beneficiary(beneficiary_id):
    fields, error = banking.validate_beneficiary(json_payload())
    if error:
        return ok({"error": error}, 400)
    if not banking.owns_resource("beneficiaries", beneficiary_id):
        return ok({"error": "Beneficiary not found."}, 404)
    record = banking.replace_beneficiary(beneficiary_id, fields)
    if record is None:
        return ok({"error": "Beneficiary not found."}, 404)
    return ok(record)


# -- simulated payments ------------------------------------------------------------------------
def _payment_response(amount, reference, record, message):
    return ok(
        {
            "status": "simulated",
            "amount": amount,
            "reference": reference,
            "message": message,
            "transaction": record,
            "account": banking.owned_record("accounts", record["accountId"]),
        },
        201,
    )


def _insufficient_funds():
    return ok({"error": banking.INSUFFICIENT_FUNDS, "code": "insufficient_funds"}, 400)


@bp.post("/transfers")
@require_auth
def transfer():
    payload = json_payload()
    amount = banking.validate_amount(payload)
    if amount is None:
        return ok({"error": AMOUNT_ERROR}, 400)
    source_account = payload.get("sourceAccount")
    beneficiary_id = payload.get("beneficiaryId")
    note = payload.get("note", "")
    if (
        not isinstance(source_account, str)
        or not isinstance(beneficiary_id, str)
        or not source_account.strip()
        or not beneficiary_id.strip()
    ):
        return ok({"error": "Source account and beneficiary are required."}, 400)
    if not isinstance(note, str) or len(note) > 80:
        return ok({"error": "Transfer note must be text with 80 characters or fewer."}, 400)
    if not banking.owns_resource("accounts", source_account):
        return ok({"error": "Source account not found."}, 404)
    if not banking.owns_resource("beneficiaries", beneficiary_id):
        return ok({"error": "Beneficiary not found."}, 404)
    beneficiary = banking.owned_record("beneficiaries", beneficiary_id)
    reference = banking.demo_reference("TRANSFER")
    record = banking.post_simulated_debit(
        source_account, amount, f"Transfer to {beneficiary['name']}", "Transfer", reference
    )
    if record is None:
        return _insufficient_funds()
    message = "Demo transfer recorded in your fictional demo data; no money moved."
    return _payment_response(amount, reference, record, message)


@bp.post("/bill-payments")
@require_auth
def bill_payment():
    payload = json_payload()
    amount = banking.validate_amount(payload)
    provider = payload.get("provider", "")
    customer = payload.get("customer", "")
    if not isinstance(provider, str) or not isinstance(customer, str):
        return ok({"error": "Provider and customer number must be text."}, 400)
    provider, customer = provider.strip(), customer.strip()
    if amount is None:
        return ok({"error": AMOUNT_ERROR}, 400)
    if not provider or not customer:
        return ok({"error": "Provider and customer number are required."}, 400)
    if len(provider) > 100 or len(customer) > 100:
        return ok({"error": "Provider and customer number must be 100 characters or fewer."}, 400)
    source_account = payload.get("sourceAccount")
    if source_account is None:
        owned_accounts = banking.owned_records("accounts")
        source_account = owned_accounts[0]["id"] if owned_accounts else ""
    if not isinstance(source_account, str) or not banking.owns_resource("accounts", source_account):
        return ok({"error": "Source account not found."}, 404)
    reference = banking.demo_reference("BILL")
    # The provider's own category (Electricity, Internet...), the same name Upcoming payments and
    # the seeded history use, never a generic "Bills".
    record = banking.post_simulated_debit(
        source_account, amount, f"{provider} bill", category_for_provider(provider), reference
    )
    if record is None:
        return _insufficient_funds()
    message = "Demo bill payment recorded in your fictional demo data; no payment was made."
    return _payment_response(amount, reference, record, message)
