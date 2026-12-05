"""Small helpers shared by every blueprint for building responses and reading requests."""

from flask import jsonify, request


def ok(data, status=200):
    response = jsonify(data)
    response.status_code = status
    return response


def json_payload():
    """The JSON body if it is an object, otherwise an empty dict."""
    payload = request.get_json(silent=True)
    return payload if isinstance(payload, dict) else {}


def client_ip():
    return request.remote_addr or "unknown"


def rate_limited(retry_after, message, code="rate_limited"):
    response = jsonify(
        {
            "error": f"{message} Try again in {retry_after} seconds.",
            "code": code,
            "retryAfter": retry_after,
        }
    )
    response.status_code = 429
    response.headers["Retry-After"] = str(retry_after)
    return response
