import json
import sqlite3
import sys
from uuid import uuid4

from flask import Blueprint, Response, current_app, g, request, stream_with_context

from db import get_db, utc_now
from llm_service import (
    MAX_REPLY_CHARS,
    LLMAuthError,
    LLMConfigurationError,
    LLMProviderError,
    LLMQuotaError,
    LLMRateLimitError,
    LLMTimeoutError,
    generate_reply,
    is_test_provider,
    stream_reply,
)
from responses import json_payload, ok, rate_limited
from security import require_auth
from services.chat_context import get_user_demo_context as default_context_builder
from services.rate_limit import hit_rate_limit

bp = Blueprint("chat", __name__, url_prefix="/api")

MAX_MESSAGE_LENGTH = 500
HISTORY_LIMIT = 8


def _collaborator(name, default):
    """Look a collaborator up on the `app` module at call time.

    The test suite replaces `app.generate_llm_reply` and `app.get_user_demo_context` with mocks.
    Resolving them here, instead of binding them at import, keeps those patches effective now that
    the code lives in this module.
    """
    app_module = sys.modules.get("app")
    return getattr(app_module, name, default) if app_module else default


# -- conversations -----------------------------------------------------------------------------
@bp.get("/conversations")
@require_auth
def list_conversations():
    rows = (
        get_db()
        .execute(
            "SELECT id,title,created_at AS createdAt,updated_at AS updatedAt "
            "FROM conversations WHERE user_id=? ORDER BY updated_at DESC",
            (g.current_user["id"],),
        )
        .fetchall()
    )
    return ok([dict(row) for row in rows])


@bp.post("/conversations")
@require_auth
def create_conversation():
    title = json_payload().get("title", "New conversation")
    if not isinstance(title, str):
        return ok({"error": "Conversation title must be text."}, 400)
    title = title.strip()[:100] or "New conversation"
    now = utc_now()
    conversation_id = str(uuid4())
    db = get_db()
    db.execute(
        "INSERT INTO conversations(id,user_id,title,created_at,updated_at) VALUES(?,?,?,?,?)",
        (conversation_id, g.current_user["id"], title, now, now),
    )
    db.commit()
    return ok({"id": conversation_id, "title": title, "createdAt": now, "updatedAt": now}, 201)


def _owns_conversation(conversation_id):
    row = (
        get_db()
        .execute(
            "SELECT 1 FROM conversations WHERE id=? AND user_id=?",
            (conversation_id, g.current_user["id"]),
        )
        .fetchone()
    )
    return row is not None


@bp.get("/conversations/<conversation_id>/messages")
@require_auth
def get_messages(conversation_id):
    if not _owns_conversation(conversation_id):
        return ok({"error": "Conversation not found."}, 404)
    rows = (
        get_db()
        .execute(
            "SELECT id,role,content,created_at AS createdAt FROM messages "
            "WHERE conversation_id=? ORDER BY created_at,id",
            (conversation_id,),
        )
        .fetchall()
    )
    return ok([dict(row) for row in rows])


@bp.delete("/conversations/<conversation_id>")
@require_auth
def delete_conversation(conversation_id):
    db = get_db()
    cursor = db.execute(
        "DELETE FROM conversations WHERE id=? AND user_id=?",
        (conversation_id, g.current_user["id"]),
    )
    db.commit()
    if cursor.rowcount == 0:
        return ok({"error": "Conversation not found."}, 404)
    return ok({"status": "deleted"})


# -- chat --------------------------------------------------------------------------------------
# Messages here reach the user's screen, so they are plain words with no setup details. What a
# developer needs (which variable to set, what to restart) goes to the server log instead.
OFFLINE_MESSAGE = (
    "Ask Finora is offline right now, so it can't answer questions. "
    "Everything else in the app still works."
)


def _provider_error_response(error):
    """Map an LLM failure to a safe client message. Provider details are never forwarded."""
    log = current_app.logger
    if isinstance(error, LLMConfigurationError):
        log.warning(
            "Ask Finora is offline: OPENAI_API_KEY is not set. Add it to backend/.env and "
            "restart Flask."
        )
        return ok({"error": OFFLINE_MESSAGE, "code": "llm_not_configured"}, 503)
    if isinstance(error, LLMAuthError):
        log.warning(
            "Ask Finora is offline: the AI provider rejected the API key. Check OPENAI_API_KEY "
            "(and OPENAI_BASE_URL for a non-OpenAI provider) in backend/.env, then restart Flask."
        )
        return ok({"error": OFFLINE_MESSAGE, "code": "llm_auth_failed"}, 502)
    if isinstance(error, LLMQuotaError):
        log.warning(
            "Ask Finora is offline: the AI provider account has no credit or quota left. "
            "Check billing on the provider dashboard."
        )
        return ok({"error": OFFLINE_MESSAGE, "code": "llm_quota_exhausted"}, 429)
    if isinstance(error, LLMRateLimitError):
        message = "Ask Finora is getting a lot of questions right now. Please wait a moment and try again."
        return ok({"error": message, "code": "llm_rate_limited"}, 429)
    if isinstance(error, LLMTimeoutError):
        message = "Ask Finora took too long to answer. Please try again."
        return ok({"error": message, "code": "llm_timeout"}, 504)
    log.warning("LLM provider request failed; details intentionally omitted from client response.")
    message = "Ask Finora couldn't answer just now. Please try again in a moment."
    return ok({"error": message, "code": "llm_unavailable"}, 502)


def _prepare_chat():
    """Validate a chat request and save the user's message.

    Shared by /chat and /chat/stream so both apply exactly the same checks: valid input, per-user
    rate limits (charged before any provider call), conversation ownership and the authorized
    banking context. Returns (error_response, None) or (None, prepared_state).
    """
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return ok({"error": "Send a valid JSON object."}, 400), None
    message = payload.get("message", "")
    if not isinstance(message, str):
        return ok({"error": "Message must be text."}, 400), None
    message = message.strip()
    if not message:
        return ok({"error": "Message is required."}, 400), None
    if len(message) > MAX_MESSAGE_LENGTH:
        return (
            ok({"error": f"Message must be {MAX_MESSAGE_LENGTH} characters or fewer."}, 400),
            None,
        )
    if "history" in payload:
        return ok({"error": "Conversation history is loaded securely from the server."}, 400), None

    # Quota is charged before any provider call so failed LLM requests still count toward cost control.
    user_id = g.current_user["id"]
    config = current_app.config
    wait = hit_rate_limit(f"chat:min:{user_id}", config["RATE_LIMIT_CHAT_PER_MINUTE"], 60)
    if wait:
        return (
            rate_limited(wait, "You are sending messages too quickly.", "chat_rate_limited"),
            None,
        )
    wait = hit_rate_limit(f"chat:day:{user_id}", config["RATE_LIMIT_CHAT_PER_DAY"], 86400)
    if wait:
        return (
            rate_limited(wait, "Daily assistant message limit reached.", "chat_quota_exceeded"),
            None,
        )

    conversation_id = payload.get("conversationId")
    if not isinstance(conversation_id, str) or not _owns_conversation(conversation_id):
        error = "A valid conversation belonging to this user is required."
        return ok({"error": error}, 404), None

    db = get_db()
    raw_history = db.execute(
        "SELECT role,content FROM messages WHERE conversation_id=? "
        "ORDER BY created_at DESC,id DESC LIMIT ?",
        (conversation_id, HISTORY_LIMIT),
    ).fetchall()
    history = [
        {"role": row["role"], "content": row["content"][:500]} for row in reversed(raw_history)
    ]
    try:
        # Identity comes from the verified server-side session, never from request JSON.
        build_context = _collaborator("get_user_demo_context", default_context_builder)
        demo_context = build_context(user_id, message)
    except (sqlite3.DatabaseError, ValueError, TypeError):
        db.rollback()
        current_app.logger.exception("Unable to retrieve authorized demo banking context.")
        error = "Banking demo information is temporarily unavailable. Please try again."
        return ok({"error": error, "code": "banking_data_unavailable"}, 503), None

    now = utc_now()
    db.execute(
        "INSERT INTO messages(id,conversation_id,role,content,created_at) VALUES(?,?,?,?,?)",
        (str(uuid4()), conversation_id, "user", message, now),
    )
    db.execute(
        "UPDATE conversations SET title=CASE WHEN title='New conversation' THEN ? ELSE title END, "
        "updated_at=? WHERE id=?",
        (message[:60], now, conversation_id),
    )
    db.commit()
    return None, {
        "message": message,
        "history": history,
        "context": demo_context,
        "conversation_id": conversation_id,
    }


def _save_assistant_reply(conversation_id, reply):
    db = get_db()
    now = utc_now()
    db.execute(
        "INSERT INTO messages(id,conversation_id,role,content,created_at) VALUES(?,?,?,?,?)",
        (str(uuid4()), conversation_id, "assistant", reply, now),
    )
    db.execute("UPDATE conversations SET updated_at=? WHERE id=?", (now, conversation_id))
    db.commit()


def _provider_labels():
    test_provider = is_test_provider()
    return {
        "provider": "test" if test_provider else "openai",
        "aiGenerated": not test_provider,
        "testProvider": test_provider,
        "simulated": True,
    }


@bp.post("/chat")
@require_auth
def chat():
    """Whole-reply chat. Kept for clients that cannot read a stream."""
    error_response, state = _prepare_chat()
    if error_response is not None:
        return error_response
    try:
        generate = _collaborator("generate_llm_reply", generate_reply)
        reply = generate(state["message"], state["history"], state["context"])
    except (LLMProviderError, LLMConfigurationError) as error:
        # Every specific LLM failure subclasses one of these two.
        return _provider_error_response(error)
    _save_assistant_reply(state["conversation_id"], reply)
    return ok({"reply": reply, **_provider_labels()})


# Shown at the end of a saved reply that did not finish, so reopening the conversation shows the
# same text the user saw, and the model's next turn knows the previous answer was incomplete.
INTERRUPTED_NOTE = "\n\n(Reply interrupted.)"
STOPPED_NOTE = "\n\n(Reply stopped.)"


def _sse(event, data):
    """One server-sent event. Data is JSON, so newlines in the reply cannot break the framing."""
    return f"event: {event}\ndata: {json.dumps(data, separators=(',', ':'))}\n\n"


@bp.post("/chat/stream")
@require_auth
def chat_stream():
    """Chat that sends the reply as server-sent events while the model writes it.

    Events: ``delta`` ({"text"}) for each piece, then ``done`` (provider labels) or ``error``
    ({"error", "code"}). Problems found before the first piece (bad input, rate limits, a missing
    or rejected API key, no credit) still return a normal JSON error with an HTTP status.
    """
    error_response, state = _prepare_chat()
    if error_response is not None:
        return error_response
    stream_fn = _collaborator("stream_llm_reply", stream_reply)
    pieces = stream_fn(state["message"], state["history"], state["context"])
    try:
        first = next(pieces)
    except StopIteration:
        return _provider_error_response(LLMProviderError("Provider returned an empty response"))
    except (LLMProviderError, LLMConfigurationError) as error:
        return _provider_error_response(error)

    conversation_id = state["conversation_id"]
    labels = _provider_labels()

    def events():
        parts = [first]
        finished = False
        try:
            yield _sse("delta", {"text": first})
            for piece in pieces:
                parts.append(piece)
                yield _sse("delta", {"text": piece})
            finished = True
            _save_assistant_reply(conversation_id, "".join(parts).strip()[:MAX_REPLY_CHARS])
            yield _sse("done", labels)
        except (LLMProviderError, LLMConfigurationError) as error:
            # Failed part-way: keep what was written, marked as interrupted.
            finished = True
            _save_assistant_reply(conversation_id, "".join(parts).strip() + INTERRUPTED_NOTE)
            body = _provider_error_response(error).get_json()
            yield _sse("error", {"error": body["error"], "code": body["code"], **labels})
        finally:
            if not finished:
                # The reader went away (Stop button, closed tab). Closing the generator stops the
                # provider stream; save what was written so the conversation matches the screen.
                pieces.close()
                _save_assistant_reply(conversation_id, "".join(parts).strip() + STOPPED_NOTE)

    response = Response(stream_with_context(events()), mimetype="text/event-stream")
    # Ask every proxy on the way (Render, Vercel, nginx-style buffers) to pass pieces straight on.
    response.headers["Cache-Control"] = "no-store, no-transform"
    response.headers["X-Accel-Buffering"] = "no"
    return response
