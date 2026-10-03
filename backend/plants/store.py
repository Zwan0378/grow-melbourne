"""Postgres side of the plant API: rate limiting, the daily model-call cap, request log, answer cache.

Vercel functions are stateless, so every counter lives in the database. Same style as
server/store.py: a short-lived connection per operation.
"""
from __future__ import annotations

import json
from typing import Protocol

import psycopg
from psycopg.rows import dict_row

# "Today" for the site-wide cap is the Melbourne calendar day, so the budget resets overnight local time.
MELBOURNE_DAY_START = "(date_trunc('day', now() AT TIME ZONE 'Australia/Melbourne') AT TIME ZONE 'Australia/Melbourne')"


class PlantStore(Protocol):
    def admit(self, client: str, per_minute: int, per_day: int) -> int | None: ...
    def claim_model_call(self, request_id: int, daily_cap: int) -> bool: ...
    def finish(self, request_id: int, outcome: str, model_ms: int | None = None,
               tokens_in: int | None = None, tokens_out: int | None = None) -> None: ...
    def cache_get(self, key: str, ttl_hours: int) -> list[dict] | None: ...
    def cache_set(self, key: str, response: list[dict]) -> None: ...


class PostgresPlantStore:
    def __init__(self, dsn: str):
        self.dsn = dsn

    def _connect(self):
        return psycopg.connect(self.dsn, row_factory=dict_row, connect_timeout=5)

    def admit(self, client: str, per_minute: int, per_day: int) -> int | None:
        """Count this client's recent requests and log this one. Returns the new row id, or None
        when the client is over a limit (a rate_limited row is still written, to spot abuse)."""
        with self._connect() as conn, conn.cursor() as cur:
            # One request per client at a time through this block, so a burst cannot all read the
            # same count and slip past the limit.
            cur.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (f"plants-client:{client}",))
            cur.execute(
                """
                SELECT count(*) FILTER (WHERE created_at > now() - interval '1 minute') AS last_minute,
                       count(*) AS last_day
                FROM plant_requests
                WHERE client_hash = %s
                  AND created_at > now() - interval '24 hours'
                  AND outcome <> 'rate_limited'
                """,
                (client,),
            )
            row = cur.fetchone()
            if row["last_minute"] >= per_minute or row["last_day"] >= per_day:
                cur.execute("INSERT INTO plant_requests (client_hash, outcome) VALUES (%s, 'rate_limited')", (client,))
                return None
            cur.execute(
                "INSERT INTO plant_requests (client_hash, outcome) VALUES (%s, 'pending') RETURNING id",
                (client,),
            )
            return cur.fetchone()["id"]

    def claim_model_call(self, request_id: int, daily_cap: int) -> bool:
        """Reserve one of today's model calls for this request. Checked and claimed under one lock,
        so the cap holds even when requests arrive together. Only requests that reach the model count."""
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute("SELECT pg_advisory_xact_lock(hashtext('plants-daily-cap'))")
            cur.execute(
                f"SELECT count(*) AS n FROM plant_requests WHERE model_ms IS NOT NULL AND created_at >= {MELBOURNE_DAY_START}"
            )
            if cur.fetchone()["n"] >= daily_cap:
                cur.execute("UPDATE plant_requests SET outcome = 'rate_limited' WHERE id = %s", (request_id,))
                return False
            cur.execute("UPDATE plant_requests SET model_ms = 0 WHERE id = %s", (request_id,))
            return True

    def finish(self, request_id: int, outcome: str, model_ms: int | None = None,
               tokens_in: int | None = None, tokens_out: int | None = None) -> None:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(
                """
                UPDATE plant_requests
                SET outcome = %s,
                    model_ms = COALESCE(%s, model_ms),
                    tokens_in = %s,
                    tokens_out = %s
                WHERE id = %s
                """,
                (outcome, model_ms, tokens_in, tokens_out, request_id),
            )

    def cache_get(self, key: str, ttl_hours: int) -> list[dict] | None:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(
                """
                SELECT response FROM plant_cache
                WHERE cache_key = %s AND created_at > now() - make_interval(hours => %s)
                """,
                (key, ttl_hours),
            )
            row = cur.fetchone()
            return row["response"] if row else None

    def cache_set(self, key: str, response: list[dict]) -> None:
        with self._connect() as conn, conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO plant_cache (cache_key, response) VALUES (%s, %s::jsonb)
                ON CONFLICT (cache_key) DO UPDATE SET response = EXCLUDED.response, created_at = now()
                """,
                (key, json.dumps(response)),
            )
            cur.execute("DELETE FROM plant_cache WHERE created_at < now() - interval '7 days'")
