"""Initial schema: users, sessions, demo banking data, conversations, rate limits.

Every statement is IF NOT EXISTS so this revision also adopts databases that were created by the
application before Alembic was introduced, without touching their data.

Revision ID: 0001
Revises:
"""

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

UPGRADE = [
    """
    CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS auth_sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
    )
    """,
    "CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON auth_sessions(expires_at)",
    """
    CREATE TABLE IF NOT EXISTS resource_ownership (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        resource_type TEXT NOT NULL,
        resource_id TEXT NOT NULL,
        PRIMARY KEY(user_id, resource_type, resource_id)
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
    )
    """,
    "CREATE INDEX IF NOT EXISTS idx_conversations_user_updated "
    "ON conversations(user_id, updated_at DESC)",
    """
    CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK(role IN ('user','assistant')),
        content TEXT NOT NULL,
        created_at TEXT NOT NULL
    )
    """,
    "CREATE INDEX IF NOT EXISTS idx_messages_conversation_created "
    "ON messages(conversation_id, created_at, id)",
    """
    CREATE TABLE IF NOT EXISTS demo_banking_data (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        resource_type TEXT NOT NULL CHECK(resource_type IN
            ('accounts','transactions','beneficiaries','cards','notifications','bills')),
        resource_id TEXT NOT NULL,
        data_json TEXT NOT NULL CHECK(json_valid(data_json)),
        PRIMARY KEY(user_id, resource_type, resource_id)
    )
    """,
    "CREATE INDEX IF NOT EXISTS idx_demo_banking_user_type "
    "ON demo_banking_data(user_id, resource_type)",
    """
    CREATE TABLE IF NOT EXISTS rate_limits (
        bucket TEXT NOT NULL,
        window_start INTEGER NOT NULL,
        count INTEGER NOT NULL,
        PRIMARY KEY(bucket, window_start)
    )
    """,
    "CREATE INDEX IF NOT EXISTS idx_rate_limits_window ON rate_limits(window_start)",
]

DOWNGRADE = [
    "DROP TABLE IF EXISTS rate_limits",
    "DROP TABLE IF EXISTS demo_banking_data",
    "DROP TABLE IF EXISTS messages",
    "DROP TABLE IF EXISTS conversations",
    "DROP TABLE IF EXISTS resource_ownership",
    "DROP TABLE IF EXISTS auth_sessions",
    "DROP TABLE IF EXISTS users",
]


def upgrade():
    for statement in UPGRADE:
        op.execute(statement)


def downgrade():
    for statement in DOWNGRADE:
        op.execute(statement)
