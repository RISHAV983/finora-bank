# Finora demo API. Build from the backend/ directory:
#   docker build -t finora-api backend
#   docker run --rm -p 5000:5000 -v finora-data:/data \
#     -e OPENAI_API_KEY=... -e CORS_ORIGINS=http://localhost:5173 finora-api
# Keep the Python minor version in sync with /.python-version and the CI workflow.
FROM python:3.15-slim AS base

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# Run as an unprivileged user; /data is the only writable location and holds the SQLite file.
RUN useradd --system --uid 10001 --create-home finora \
    && mkdir /data && chown finora /data
WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY --chown=finora . .

USER finora
ENV FLASK_HOST=0.0.0.0 \
    PORT=5000 \
    FINORA_DATABASE_PATH=/data/finora.sqlite3 \
    FINORA_ALLOW_BEARER_AUTH=0 \
    FINORA_COOKIE_SECURE=1
VOLUME /data
EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import os,urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ[\"PORT\"]}/api/health', timeout=4)"

# Two workers share the SQLite file (WAL-less, busy_timeout set); see README "Known limitations".
CMD ["sh", "-c", "exec gunicorn --workers 2 --threads 4 --timeout 60 --bind 0.0.0.0:${PORT} app:app"]
