"""Streaming chat: POST /api/chat/stream and llm_service.stream_reply.

The route sends the reply as server-sent events while the model writes it. These tests check the
event format, that the same checks as /api/chat apply, that setup errors still return normal HTTP
errors, and that interrupted or stopped replies are saved exactly as the user saw them.
"""

import json
import os
import sys
import tempfile
import types
import unittest
from unittest.mock import MagicMock, patch

import app as finora
from app import app
from llm_service import (
    MAX_REPLY_CHARS,
    LLMConfigurationError,
    LLMProviderError,
    LLMQuotaError,
    LLMTimeoutError,
    stream_reply,
)


def parse_events(body):
    """Split a text/event-stream body into (event, data) pairs."""
    events = []
    for frame in body.strip().split("\n\n"):
        fields = dict(line.split(": ", 1) for line in frame.split("\n") if ": " in line)
        events.append((fields["event"], json.loads(fields["data"])))
    return events


class ChatStreamRouteTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.saved = {
            k: app.config[k] for k in ("RATE_LIMIT_CHAT_PER_MINUTE", "RATE_LIMIT_CHAT_PER_DAY")
        }
        app.config.update(TESTING=True, DATABASE=os.path.join(self.temp.name, "stream.sqlite3"))
        with app.app_context():
            finora.init_db()
        self.client = app.test_client()
        body = self.client.post(
            "/api/auth/register",
            json={"name": "Stream", "email": "stream@example.test", "password": "pw-123456789"},
        ).get_json()
        self.headers = {"Authorization": f"Bearer {body['token']}"}
        self.conversation = self.new_conversation()

    def tearDown(self):
        app.config.update(self.saved)
        self.temp.cleanup()

    def new_conversation(self, headers=None):
        return self.client.post(
            "/api/conversations", json={}, headers=headers or self.headers
        ).get_json()["id"]

    def post(self, message="What is my balance?", conversation=None, **kwargs):
        return self.client.post(
            "/api/chat/stream",
            json={"message": message, "conversationId": conversation or self.conversation},
            headers=self.headers,
            **kwargs,
        )

    def saved_messages(self, conversation=None):
        return self.client.get(
            f"/api/conversations/{conversation or self.conversation}/messages",
            headers=self.headers,
        ).get_json()

    def fake_stream(self, *pieces, fail_with=None):
        def generator(message, history, context):
            yield from pieces
            if fail_with is not None:
                raise fail_with

        return patch("app.stream_llm_reply", side_effect=generator)

    # -- happy path ------------------------------------------------------------------------------
    def test_reply_arrives_as_delta_events_then_done_and_is_saved_whole(self):
        with self.fake_stream("Your total ", "balance is ", "$37,340.55."):
            response = self.post()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.mimetype, "text/event-stream")
        events = parse_events(response.get_data(as_text=True))
        self.assertEqual(
            [e for e in events if e[0] == "delta"],
            [
                ("delta", {"text": "Your total "}),
                ("delta", {"text": "balance is "}),
                ("delta", {"text": "$37,340.55."}),
            ],
        )
        self.assertEqual(events[-1][0], "done")
        self.assertEqual(events[-1][1]["simulated"], True)
        saved = self.saved_messages()
        self.assertEqual([m["role"] for m in saved], ["user", "assistant"])
        self.assertEqual(saved[1]["content"], "Your total balance is $37,340.55.")

    def test_headers_ask_every_proxy_not_to_buffer_or_compress(self):
        with self.fake_stream("ok"):
            response = self.post()
        self.assertEqual(response.headers["Cache-Control"], "no-store, no-transform")
        self.assertEqual(response.headers["X-Accel-Buffering"], "no")

    def test_newlines_in_the_reply_cannot_break_the_event_framing(self):
        with self.fake_stream("Line one\n\nevent: done\ndata: {}\n\n", "Line two"):
            events = parse_events(self.post().get_data(as_text=True))
        self.assertEqual([name for name, _ in events], ["delta", "delta", "done"])
        self.assertEqual(events[0][1]["text"], "Line one\n\nevent: done\ndata: {}\n\n")

    def test_test_provider_streams_word_by_word_and_says_it_is_not_ai(self):
        with patch.dict(os.environ, {"FINORA_TEST_LLM": "1"}):
            events = parse_events(self.post("What is my balance?").get_data(as_text=True))
        deltas = [data["text"] for name, data in events if name == "delta"]
        self.assertGreater(len(deltas), 5)
        self.assertEqual(
            "".join(deltas),
            "TEST PROVIDER (not AI): The fictional demo total balance is $37,340.55 across 2 account(s).",
        )
        self.assertEqual(events[-1], ("done", {**events[-1][1], "testProvider": True}))
        self.assertFalse(events[-1][1]["aiGenerated"])

    # -- same checks as /api/chat ----------------------------------------------------------------
    def test_input_and_ownership_checks_match_the_whole_reply_endpoint(self):
        with self.fake_stream("never sent") as stream:
            self.assertEqual(self.post("   ").status_code, 400)
            self.assertEqual(self.post("x" * 501).status_code, 400)
            self.assertEqual(self.post(conversation="not-mine").status_code, 404)
            other = self.client.post(
                "/api/auth/register",
                json={"name": "Other", "email": "other@example.test", "password": "pw-123456789"},
            ).get_json()
            foreign = self.new_conversation({"Authorization": f"Bearer {other['token']}"})
            self.assertEqual(self.post(conversation=foreign).status_code, 404)
        stream.assert_not_called()

    def test_rate_limit_is_shared_with_the_whole_reply_endpoint(self):
        app.config["RATE_LIMIT_CHAT_PER_MINUTE"] = 2
        with self.fake_stream("ok"), patch("app.generate_llm_reply", return_value="ok"):
            self.assertEqual(self.post().status_code, 200)
            whole = self.client.post(
                "/api/chat",
                json={"message": "hi", "conversationId": self.conversation},
                headers=self.headers,
            )
            self.assertEqual(whole.status_code, 200)
            limited = self.post()
        self.assertEqual(limited.status_code, 429)
        self.assertEqual(limited.get_json()["code"], "chat_rate_limited")

    def test_unauthenticated_requests_are_rejected(self):
        response = self.client.post(
            "/api/chat/stream", json={"message": "hi", "conversationId": self.conversation}
        )
        self.assertEqual(response.status_code, 401)

    # -- errors ----------------------------------------------------------------------------------
    def test_setup_errors_before_the_first_piece_return_normal_http_errors(self):
        cases = [
            (LLMConfigurationError(), 503, "llm_not_configured"),
            (LLMQuotaError(), 429, "llm_quota_exhausted"),
            (LLMTimeoutError(), 504, "llm_timeout"),
        ]
        for error, status, code in cases:
            with self.subTest(code=code), self.fake_stream(fail_with=error):
                response = self.post()
                self.assertEqual(response.status_code, status)
                self.assertEqual(response.get_json()["code"], code)
        # The question is kept, as with /api/chat; no reply is saved.
        self.assertEqual({m["role"] for m in self.saved_messages()}, {"user"})

    def test_failure_part_way_sends_an_error_event_and_saves_the_partial_reply(self):
        with self.fake_stream("Your balance ", "is", fail_with=LLMTimeoutError()):
            events = parse_events(self.post().get_data(as_text=True))
        self.assertEqual([name for name, _ in events], ["delta", "delta", "error"])
        self.assertEqual(events[-1][1]["code"], "llm_timeout")
        self.assertIn("took too long", events[-1][1]["error"])
        self.assertEqual(
            self.saved_messages()[-1]["content"], "Your balance is\n\n(Reply interrupted.)"
        )

    def test_reader_leaving_stops_the_provider_and_saves_what_was_shown(self):
        closed = []

        def generator(message, history, context):
            try:
                yield "First part. "
                yield "Second part. "
                yield "Never reached."
            finally:
                closed.append(True)

        with patch("app.stream_llm_reply", side_effect=generator):
            response = self.post()
            chunks = response.response
            next(chunks)  # the user reads the first event, then presses Stop
            response.close()
        self.assertEqual(closed, [True])
        saved = self.saved_messages()[-1]
        self.assertEqual(saved["role"], "assistant")
        self.assertEqual(saved["content"], "First part.\n\n(Reply stopped.)")


class StreamReplyProviderTests(unittest.TestCase):
    """stream_reply against a fake OpenAI SDK: no network, no real key."""

    def fake_openai(self, chunks=(), create_error=None, iter_error=None):
        module = types.ModuleType("openai")
        for name in (
            "APIConnectionError",
            "APIStatusError",
            "APITimeoutError",
            "AuthenticationError",
            "RateLimitError",
        ):
            setattr(module, name, type(name, (Exception,), {}))
        stream = MagicMock()

        def iterate():
            for text in chunks:
                delta = types.SimpleNamespace(content=text)
                yield types.SimpleNamespace(choices=[types.SimpleNamespace(delta=delta)])
            if iter_error:
                raise iter_error(module)

        stream.__iter__.side_effect = lambda: iterate()
        client = MagicMock()
        if create_error:
            client.chat.completions.create.side_effect = create_error(module)
        else:
            client.chat.completions.create.return_value = stream
        module.OpenAI = MagicMock(return_value=client)
        return module, client, stream

    def run_stream(self, module):
        env = {"OPENAI_API_KEY": "test-key-not-real"}
        with patch.dict(sys.modules, {"openai": module}), patch.dict(os.environ, env):
            os.environ.pop("FINORA_TEST_LLM", None)
            return list(stream_reply("How much money do I have?", [], {"demo_only": True}))

    def test_requests_a_stream_and_yields_each_text_piece_skipping_empty_ones(self):
        module, client, stream = self.fake_openai(["You have ", None, "", "$37,340.55."])
        self.assertEqual(self.run_stream(module), ["You have ", "$37,340.55."])
        kwargs = client.chat.completions.create.call_args.kwargs
        self.assertIs(kwargs["stream"], True)
        self.assertEqual(kwargs["temperature"], 0.1)
        self.assertTrue(kwargs["messages"][0]["content"].startswith("You are Ask Finora"))
        stream.close.assert_called_once()

    def test_errors_when_starting_are_mapped_like_the_whole_reply_call(self):
        def quota(module):
            error = module.RateLimitError("no credit")
            error.code = "insufficient_quota"
            return error

        module, _, _ = self.fake_openai(create_error=quota)
        with self.assertRaises(LLMQuotaError):
            self.run_stream(module)

    def test_errors_part_way_are_mapped_and_the_stream_is_closed(self):
        module, _, stream = self.fake_openai(
            ["partial "], iter_error=lambda m: m.APITimeoutError("slow")
        )
        with self.assertRaises(LLMTimeoutError):
            self.run_stream(module)
        stream.close.assert_called_once()

    def test_an_empty_stream_is_an_error_not_a_blank_reply(self):
        module, _, _ = self.fake_openai([None, ""])
        with self.assertRaises(LLMProviderError):
            self.run_stream(module)

    def test_reply_is_capped_at_the_same_length_as_the_whole_reply_call(self):
        module, _, stream = self.fake_openai(["x" * 5000, "y" * 5000, "never"])
        pieces = self.run_stream(module)
        self.assertEqual(sum(len(p) for p in pieces), MAX_REPLY_CHARS)
        stream.close.assert_called_once()

    def test_missing_key_is_raised_before_any_piece(self):
        with patch.dict(os.environ, {"OPENAI_API_KEY": ""}):
            os.environ.pop("FINORA_TEST_LLM", None)
            with self.assertRaises(LLMConfigurationError):
                next(stream_reply("hi", [], {}))


if __name__ == "__main__":
    unittest.main()
