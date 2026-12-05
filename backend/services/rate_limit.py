import time

from db import get_db


def hit_rate_limit(bucket, limit, window_seconds):
    """Count one hit in a fixed window. Returns 0 if allowed, else seconds until the window resets."""
    now = int(time.time())
    window_start = now - now % window_seconds
    db = get_db()
    row = db.execute(
        "INSERT INTO rate_limits(bucket,window_start,count) VALUES(?,?,1) "
        "ON CONFLICT(bucket,window_start) DO UPDATE SET count=count+1 RETURNING count",
        (bucket, window_start),
    ).fetchone()
    if row["count"] == 1:
        db.execute("DELETE FROM rate_limits WHERE window_start < ?", (now - 2 * 86400,))
    db.commit()
    if row["count"] > limit:
        return max(window_start + window_seconds - now, 1)
    return 0
