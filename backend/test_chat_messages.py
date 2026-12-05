"""Chat error messages reach the user's screen, so they must never contain setup details."""

import unittest

from app import app
from blueprints.chat import _provider_error_response
from llm_service import (
    LLMAuthError,
    LLMConfigurationError,
    LLMProviderError,
    LLMQuotaError,
    LLMRateLimitError,
    LLMTimeoutError,
)

DEVELOPER_WORDS = ("OPENAI", ".env", "Flask", "backend", "API key", "restart", "configur")


class ChatErrorMessageTests(unittest.TestCase):
    def test_client_messages_have_no_setup_details(self):
        errors = (
            LLMConfigurationError(),
            LLMAuthError(),
            LLMQuotaError(),
            LLMRateLimitError(),
            LLMTimeoutError(),
            LLMProviderError("secret detail"),
        )
        with app.app_context():
            for error in errors:
                with self.subTest(error=type(error).__name__):
                    body = _provider_error_response(error).get_json()
                    self.assertTrue(body["error"])
                    self.assertTrue(body["code"].startswith("llm_"))
                    for word in DEVELOPER_WORDS:
                        self.assertNotIn(word.lower(), body["error"].lower())

    def test_setup_problems_share_one_offline_message(self):
        with app.app_context():
            messages = {
                _provider_error_response(error).get_json()["error"]
                for error in (LLMConfigurationError(), LLMAuthError(), LLMQuotaError())
            }
        self.assertEqual(len(messages), 1)
        self.assertIn("offline", messages.pop())


if __name__ == "__main__":
    unittest.main()
