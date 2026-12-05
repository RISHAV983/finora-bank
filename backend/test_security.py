import os
import tempfile
import unittest

import app as finora
from app import app

BROWSER = {"X-Finora-Session": "cookie"}
GOOD_ORIGIN = "http://localhost:5173"
CREDENTIALS = {
    "name": "Cookie User",
    "email": "cookie@example.com",
    "password": "cookie-password-1",
}


class CookieSessionTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.saved = {k: app.config[k] for k in ("ALLOW_BEARER_AUTH", "COOKIE_SECURE")}
        app.config.update(TESTING=True, DATABASE=os.path.join(self.temp.name, "sec.sqlite3"))
        with app.app_context():
            finora.init_db()
        self.client = app.test_client()
        self.register = self.client.post("/api/auth/register", json=CREDENTIALS, headers=BROWSER)

    def tearDown(self):
        app.config.update(self.saved)
        self.temp.cleanup()

    def csrf(self):
        return {"X-CSRF-Token": self.register.get_json()["csrfToken"]}

    def set_cookie_header(self, response=None):
        response = response or self.register
        return next(
            v for v in response.headers.getlist("Set-Cookie") if v.startswith("finora_session=")
        )

    def test_cookie_has_httponly_secure_samesite_lax_and_scoped_path(self):
        header = self.set_cookie_header()
        for attribute in ("HttpOnly", "Secure", "SameSite=Lax", "Path=/api"):
            self.assertIn(attribute, header)
        self.assertIn("Max-Age=", header)

    def test_cookie_mode_never_puts_the_token_in_the_response_body(self):
        body = self.register.get_json()
        self.assertNotIn("token", body)
        self.assertEqual(len(body["csrfToken"]), 64)

    def test_cookie_authenticates_reads_without_a_csrf_token(self):
        self.assertEqual(self.client.get("/api/accounts").status_code, 200)
        me = self.client.get("/api/auth/me")
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.get_json()["csrfToken"], self.register.get_json()["csrfToken"])

    def test_cookie_writes_require_the_csrf_header(self):
        payload = {"name": "Taylor Demo", "bank": "Example Bank", "lastFour": "1234"}
        self.assertEqual(self.client.post("/api/beneficiaries", json=payload).status_code, 403)
        forged = {"X-CSRF-Token": "0" * 64}
        self.assertEqual(
            self.client.post("/api/beneficiaries", json=payload, headers=forged).status_code, 403
        )
        self.assertEqual(
            self.client.post("/api/beneficiaries", json=payload, headers=self.csrf()).status_code,
            201,
        )

    def test_csrf_failure_is_reported_with_a_stable_code(self):
        response = self.client.post("/api/conversations", json={})
        self.assertEqual((response.status_code, response.get_json()["code"]), (403, "csrf_failed"))

    def test_csrf_token_from_another_session_is_rejected(self):
        other = app.test_client()
        other_body = other.post(
            "/api/auth/register",
            json={**CREDENTIALS, "email": "second@example.com"},
            headers=BROWSER,
        ).get_json()
        response = self.client.post(
            "/api/conversations", json={}, headers={"X-CSRF-Token": other_body["csrfToken"]}
        )
        self.assertEqual(response.status_code, 403)

    def test_logout_clears_cookie_and_the_old_cookie_cannot_be_replayed(self):
        stolen = self.set_cookie_header().split(";")[0].split("=", 1)[1]
        response = self.client.post("/api/auth/logout", headers=self.csrf())
        self.assertEqual(response.status_code, 200)
        self.assertIn("finora_session=;", self.set_cookie_header(response))
        replay = app.test_client()
        replay.set_cookie("finora_session", stolen, domain="localhost")
        self.assertEqual(replay.get("/api/auth/me").status_code, 401)

    def test_expired_cookie_session_is_rejected_and_the_cookie_cleared(self):
        with app.app_context():
            db = finora.get_db()
            db.execute("UPDATE auth_sessions SET expires_at='2000-01-01T00:00:00+00:00'")
            db.commit()
        response = self.client.get("/api/accounts")
        self.assertEqual(response.status_code, 401)
        self.assertIn("finora_session=;", self.set_cookie_header(response))

    def test_login_in_cookie_mode_sets_a_fresh_cookie(self):
        client = app.test_client()
        response = client.post(
            "/api/auth/login",
            json={"email": CREDENTIALS["email"], "password": CREDENTIALS["password"]},
            headers=BROWSER,
        )
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("token", response.get_json())
        self.assertEqual(client.get("/api/accounts").status_code, 200)

    def test_bearer_clients_need_no_csrf_token_and_get_no_cookie(self):
        client = app.test_client()
        response = client.post(
            "/api/auth/login",
            json={"email": CREDENTIALS["email"], "password": CREDENTIALS["password"]},
        )
        self.assertIn("token", response.get_json())
        self.assertEqual(response.headers.getlist("Set-Cookie"), [])
        headers = {"Authorization": f"Bearer {response.get_json()['token']}"}
        self.assertEqual(
            client.post("/api/conversations", json={}, headers=headers).status_code, 201
        )

    def test_with_bearer_disabled_the_cookie_is_the_only_mode(self):
        app.config["ALLOW_BEARER_AUTH"] = False
        client = app.test_client()
        response = client.post(
            "/api/auth/register", json={**CREDENTIALS, "email": "prod@example.com"}
        )
        self.assertNotIn("token", response.get_json())
        self.assertTrue(response.headers.getlist("Set-Cookie"))
        self.assertEqual(client.get("/api/accounts").status_code, 200)
        leaked = {"Authorization": "Bearer anything"}
        self.assertEqual(app.test_client().get("/api/accounts", headers=leaked).status_code, 401)

    def test_secure_flag_can_be_disabled_for_plain_http_dev(self):
        app.config["COOKIE_SECURE"] = False
        client = app.test_client()
        response = client.post(
            "/api/auth/register", json={**CREDENTIALS, "email": "dev@example.com"}, headers=BROWSER
        )
        self.assertNotIn("Secure", self.set_cookie_header(response))


class OriginAndHeaderTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        app.config.update(TESTING=True, DATABASE=os.path.join(self.temp.name, "hdr.sqlite3"))
        with app.app_context():
            finora.init_db()
        self.client = app.test_client()

    def tearDown(self):
        self.temp.cleanup()

    def test_writes_from_unknown_origins_are_refused_even_before_authentication(self):
        response = self.client.post(
            "/api/auth/login", json={}, headers={"Origin": "https://evil.example"}
        )
        self.assertEqual(
            (response.status_code, response.get_json()["code"]), (403, "origin_not_allowed")
        )

    def test_writes_from_the_configured_origin_are_allowed(self):
        response = self.client.post("/api/auth/login", json={}, headers={"Origin": GOOD_ORIGIN})
        self.assertEqual(response.status_code, 400)

    def test_npm_start_port_3000_is_allowed_by_default(self):
        for origin in ("http://localhost:3000", "http://127.0.0.1:3000"):
            response = self.client.post("/api/auth/login", json={}, headers={"Origin": origin})
            self.assertEqual(response.status_code, 400, origin)  # past the origin check

    def test_cross_origin_reads_are_not_blocked_by_the_origin_rule(self):
        response = self.client.get("/api/health", headers={"Origin": "https://evil.example"})
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("Access-Control-Allow-Origin", response.headers)

    def test_cors_preflight_allows_credentials_and_the_csrf_header_for_known_origin_only(self):
        ask = {
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "x-csrf-token,content-type",
        }
        allowed = self.client.options("/api/transfers", headers={"Origin": GOOD_ORIGIN, **ask})
        self.assertEqual(allowed.headers["Access-Control-Allow-Origin"], GOOD_ORIGIN)
        self.assertEqual(allowed.headers["Access-Control-Allow-Credentials"], "true")
        self.assertIn("x-csrf-token", allowed.headers["Access-Control-Allow-Headers"].lower())
        refused = self.client.options(
            "/api/transfers", headers={"Origin": "https://evil.example", **ask}
        )
        self.assertNotIn("Access-Control-Allow-Origin", refused.headers)

    def test_security_headers_are_present(self):
        response = self.client.get("/api/health")
        self.assertEqual(response.headers["X-Content-Type-Options"], "nosniff")
        self.assertIn("default-src 'none'", response.headers["Content-Security-Policy"])
        self.assertIn("frame-ancestors 'none'", response.headers["Content-Security-Policy"])
        self.assertEqual(response.headers["X-Frame-Options"], "DENY")
        self.assertEqual(response.headers["Cache-Control"], "no-store")

    def test_hsts_is_sent_only_over_https(self):
        self.assertNotIn("Strict-Transport-Security", self.client.get("/api/health").headers)
        secure = self.client.get("/api/health", headers={"X-Forwarded-Proto": "https"})
        self.assertIn("max-age=31536000", secure.headers["Strict-Transport-Security"])
        self.assertIn("includeSubDomains", secure.headers["Strict-Transport-Security"])


if __name__ == "__main__":
    unittest.main()
