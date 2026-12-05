import os
import tempfile
import threading
import unittest
from unittest.mock import patch

import app as finora
from app import app


class ServerSideStateTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        app.config.update(TESTING=True, DATABASE=os.path.join(self.temp.name, "state.sqlite3"))
        with app.app_context():
            finora.init_db()
        self.client = app.test_client()
        self.headers, self.user = self.sign_up("owner@example.com")
        self.conversation = self.client.post(
            "/api/conversations", json={}, headers=self.headers
        ).get_json()["id"]

    def tearDown(self):
        self.temp.cleanup()

    def sign_up(self, email):
        response = self.client.post(
            "/api/auth/register",
            json={"name": "Owner", "email": email, "password": "password-12345"},
        )
        body = response.get_json()
        return {"Authorization": f"Bearer {body['token']}"}, body["user"]

    def get(self, path, headers=None):
        return self.client.get(f"/api/{path}", headers=headers or self.headers).get_json()

    def account(self, account_id="CHK-001", headers=None):
        return next(a for a in self.get("accounts", headers) if a["id"] == account_id)

    def transfer(self, amount, headers=None, **extra):
        body = {"amount": amount, "sourceAccount": "CHK-001", "beneficiaryId": "ben-1", **extra}
        return self.client.post("/api/transfers", json=body, headers=headers or self.headers)

    def chatbot_context(self, message="What is my balance?"):
        with patch("app.generate_llm_reply", return_value="ok") as generate:
            self.client.post(
                "/api/chat",
                json={"message": message, "conversationId": self.conversation},
                headers=self.headers,
            )
        return generate.call_args.args[2]

    # -- transfers -------------------------------------------------------------------------
    def test_transfer_debits_the_account_and_records_a_transaction(self):
        before = self.account()
        response = self.transfer(100.25)
        self.assertEqual(response.status_code, 201)
        body = response.get_json()
        self.assertEqual(body["status"], "simulated")
        after = self.account()
        self.assertEqual(after["balance"], round(before["balance"] - 100.25, 2))
        self.assertEqual(after["available"], round(before["available"] - 100.25, 2))
        self.assertEqual(body["account"], after)
        newest = self.get("transactions")[0]
        self.assertEqual(newest["id"], body["transaction"]["id"])
        self.assertEqual(
            (newest["amount"], newest["type"], newest["status"]), (-100.25, "debit", "Simulated")
        )
        self.assertEqual(newest["description"], "Transfer to Ava Johnson")

    def test_the_chatbot_reads_exactly_what_the_api_returns_after_a_transfer(self):
        self.transfer(250)
        context = self.chatbot_context("What is my balance?")
        api_accounts = self.get("accounts")
        self.assertEqual(
            [(a["name"], a["balance"], a["available"]) for a in context["accounts"]],
            [(a["name"], a["balance"], a["available"]) for a in api_accounts],
        )
        self.assertEqual(
            context["account_totals"]["total_balance"],
            round(sum(a["balance"] for a in api_accounts), 2),
        )
        spending = self.chatbot_context("Show my recent transactions")["recent_transactions"]
        self.assertEqual(spending[0]["description"], "Transfer to Ava Johnson")

    def test_repeated_small_transfers_do_not_accumulate_float_error(self):
        before = self.account()["balance"]
        for _ in range(3):
            self.transfer(0.10)
        self.assertEqual(self.account()["balance"], round(before - 0.30, 2))

    def test_insufficient_funds_is_rejected_and_changes_nothing(self):
        before, count = self.account(), len(self.get("transactions"))
        response = self.transfer(before["available"] + 0.01)
        self.assertEqual(
            (response.status_code, response.get_json()["code"]), (400, "insufficient_funds")
        )
        self.assertEqual(self.account(), before)
        self.assertEqual(len(self.get("transactions")), count)

    def test_transfer_to_another_users_beneficiary_changes_nothing(self):
        other, _ = self.sign_up("other@example.com")
        record = self.client.post(
            "/api/beneficiaries",
            json={"name": "Private One", "bank": "Example Bank", "lastFour": "1111"},
            headers=other,
        ).get_json()
        before = self.account()
        self.assertEqual(self.transfer(5, beneficiaryId=record["id"]).status_code, 404)
        self.assertEqual(self.account(), before)

    def test_transfers_never_touch_another_users_data(self):
        other, _ = self.sign_up("other2@example.com")
        before = self.account(headers=other)
        self.transfer(500)
        self.assertEqual(self.account(headers=other), before)
        self.assertEqual(len(self.get("transactions", other)), 10)

    def test_concurrent_transfers_cannot_spend_the_same_money_twice(self):
        with app.app_context():
            db = finora.get_db()
            db.execute(
                "UPDATE demo_banking_data SET data_json=json_set(data_json,'$.available',100.0) "
                "WHERE user_id=? AND resource_id='CHK-001'",
                (self.user["id"],),
            )
            db.commit()
        statuses = []
        barrier = threading.Barrier(2)

        def attempt():
            client = app.test_client()
            barrier.wait()
            statuses.append(
                client.post(
                    "/api/transfers",
                    json={"amount": 80, "sourceAccount": "CHK-001", "beneficiaryId": "ben-1"},
                    headers=self.headers,
                ).status_code
            )

        threads = [threading.Thread(target=attempt) for _ in range(2)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(sorted(statuses), [201, 400])
        self.assertEqual(self.account()["available"], 20.0)

    # -- bills -----------------------------------------------------------------------------
    def test_bill_payment_debits_the_default_account_and_can_target_another(self):
        before = self.account()
        response = self.client.post(
            "/api/bill-payments",
            json={"amount": 42, "provider": "Bright Mobile", "customer": "CUS-1"},
            headers=self.headers,
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(self.account()["balance"], round(before["balance"] - 42, 2))
        self.assertEqual(self.get("transactions")[0]["description"], "Bright Mobile bill")
        savings = self.account("SAV-002")
        self.client.post(
            "/api/bill-payments",
            json={
                "amount": 10,
                "provider": "Bright Mobile",
                "customer": "CUS-1",
                "sourceAccount": "SAV-002",
            },
            headers=self.headers,
        )
        self.assertEqual(self.account("SAV-002")["balance"], round(savings["balance"] - 10, 2))
        unknown = self.client.post(
            "/api/bill-payments",
            json={"amount": 10, "provider": "X", "customer": "C", "sourceAccount": "NOPE"},
            headers=self.headers,
        )
        self.assertEqual(unknown.status_code, 404)

    def test_bills_endpoint_lists_the_users_upcoming_bills(self):
        bills = self.get("bills")
        self.assertEqual(
            [b["provider"] for b in bills],
            ["Metro Energy", "CloudStream Internet", "HealthPlus Insurance"],
        )
        self.assertEqual(self.client.get("/api/bills").status_code, 401)

    # -- cards -----------------------------------------------------------------------------
    def test_card_freeze_persists_and_the_chatbot_sees_it(self):
        response = self.client.patch(
            "/api/cards/card-1", json={"frozen": True}, headers=self.headers
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            (response.get_json()["frozen"], response.get_json()["status"]), (True, "Frozen")
        )
        card = next(c for c in self.get("cards") if c["id"] == "card-1")
        self.assertEqual((card["frozen"], card["status"]), (True, "Frozen"))
        statuses = {
            c["name"]: c["status"]
            for c in self.chatbot_context("Which of my cards are frozen?")["cards"]
        }
        self.assertEqual(statuses["Finora Platinum"], "Frozen")
        self.assertEqual(statuses["Finora Everyday"], "Active")
        self.client.patch("/api/cards/card-1", json={"frozen": False}, headers=self.headers)
        self.assertEqual(
            next(c for c in self.get("cards") if c["id"] == "card-1")["status"], "Active"
        )

    def test_card_updates_are_validated_and_private(self):
        for body in ({}, {"frozen": "yes"}, {"frozen": 1}):
            self.assertEqual(
                self.client.patch("/api/cards/card-1", json=body, headers=self.headers).status_code,
                400,
            )
        self.assertEqual(
            self.client.patch(
                "/api/cards/nope", json={"frozen": True}, headers=self.headers
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.patch("/api/cards/card-1", json={"frozen": True}).status_code, 401
        )
        other, _ = self.sign_up("other3@example.com")
        self.client.patch("/api/cards/card-1", json={"frozen": True}, headers=self.headers)
        self.assertFalse(next(c for c in self.get("cards", other) if c["id"] == "card-1")["frozen"])

    def test_cards_stored_before_the_frozen_flag_existed_are_normalised(self):
        with app.app_context():
            db = finora.get_db()
            db.execute(
                "UPDATE demo_banking_data SET data_json=json_remove(data_json,'$.frozen') "
                "WHERE user_id=? AND resource_type='cards'",
                (self.user["id"],),
            )
            db.commit()
        self.assertEqual([c["frozen"] for c in self.get("cards")], [False, False])

    # -- notifications ---------------------------------------------------------------------
    def test_marking_a_notification_read_persists(self):
        response = self.client.patch(
            "/api/notifications/n1", json={"read": True}, headers=self.headers
        )
        self.assertEqual((response.status_code, response.get_json()["read"]), (200, True))
        self.assertEqual([n["read"] for n in self.get("notifications")], [True, False, True])
        self.assertEqual(
            self.client.patch(
                "/api/notifications/n1", json={"read": "x"}, headers=self.headers
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.patch(
                "/api/notifications/zz", json={"read": True}, headers=self.headers
            ).status_code,
            404,
        )
        other, _ = self.sign_up("other4@example.com")
        self.assertFalse(self.get("notifications", other)[0]["read"] is True)


if __name__ == "__main__":
    unittest.main()
