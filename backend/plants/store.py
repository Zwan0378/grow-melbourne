"""Postgres counters and answer cache, all bounded by the request's deadline."""
from __future__ import annotations

import asyncio
import json
import math
from typing import Protocol

import psycopg
from psycopg.rows import dict_row

from .deadline import Deadline, DeadlineExceeded

MELBOURNE_DAY_START = "(date_trunc('day', now() AT TIME ZONE 'Australia/Melbourne') AT TIME ZONE 'Australia/Melbourne')"
DB_TIMEOUT_MS = 3000


class PlantStore(Protocol):
    def admit(self, client: str, per_minute: int, per_day: int, *, deadline: Deadline | None = None) -> int | None: ...
    def claim_model_call(self, request_id: int, daily_cap: int, *, deadline: Deadline | None = None) -> bool: ...
    def finish(self, request_id: int, outcome: str, model_ms: int | None = None,
               tokens_in: int | None = None, tokens_out: int | None = None, *, deadline: Deadline | None = None) -> None: ...
    def cache_get(self, key: str, ttl_hours: int, *, deadline: Deadline | None = None) -> list[dict] | None: ...
    def cache_set(self, key: str, response: list[dict], *, deadline: Deadline | None = None) -> None: ...


class _BudgetCursor:
    def __init__(self, cursor, deadline: Deadline):
        self.cursor = cursor
        self.deadline = deadline

    async def configure(self) -> None:
        self.deadline.check()
        milliseconds = max(1, min(DB_TIMEOUT_MS, int(self.deadline.remaining() * 1000)))
        await self.cursor.execute(
            "SELECT set_config('statement_timeout', %s, true), set_config('lock_timeout', %s, true)",
            (str(milliseconds), str(milliseconds)),
        )
        self.deadline.check()

    async def execute(self, query, params=None) -> None:
        await self.configure()
        await self.cursor.execute(query, params)
        self.deadline.check()

    async def fetchone(self):
        self.deadline.check()
        return await self.cursor.fetchone()


class PostgresPlantStore:
    def __init__(self, dsn: str):
        self.dsn = dsn

    def _run(self, transaction, deadline: Deadline | None):
        budget = deadline or Deadline.after(9.0)
        connection = None

        def abort() -> None:
            if connection is not None:
                # Windows selectors cannot poll an fd after its socket is closed.
                # Unregister it before closing and before task cancellation runs.
                if not connection.closed:
                    descriptor = connection.pgconn.socket
                    loop = asyncio.get_running_loop()
                    loop.remove_reader(descriptor)
                    loop.remove_writer(descriptor)
                # Close the socket before cancelling: no extra cancellation network trip.
                connection.pgconn.finish()

        async def operation():
            nonlocal connection
            budget.check()
            timeout_ms = max(1, min(DB_TIMEOUT_MS, int(budget.remaining() * 1000)))
            connection = await psycopg.AsyncConnection.connect(
                self.dsn, row_factory=dict_row,
                # libpq rounds connection timeouts up to at least two seconds. The outer
                # cancellable deadline, not this coarse setting, enforces the exact limit.
                connect_timeout=max(2, math.ceil(min(5.0, budget.remaining()))),
                options=f"-c statement_timeout={timeout_ms} -c lock_timeout={timeout_ms}",
            )
            try:
                budget.check()
                cursor = _BudgetCursor(connection.cursor(), budget)
                result = await transaction(cursor)
                await cursor.configure()
                await connection.commit()
                budget.check()
                return result
            finally:
                # close() closes libpq locally; an uncommitted transaction is discarded.
                # Do not perform a rollback round trip after a timeout.
                await connection.close()

        try:
            return budget.run(operation, abort)
        except (psycopg.errors.QueryCanceled, psycopg.errors.LockNotAvailable) as exc:
            raise DeadlineExceeded("plant database operation timed out") from exc

    def admit(self, client: str, per_minute: int, per_day: int, *, deadline: Deadline | None = None) -> int | None:
        async def transaction(cur):
            await cur.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (f"plants-client:{client}",))
            await cur.execute(
                """
                SELECT count(*) FILTER (WHERE created_at > now() - interval '1 minute') AS last_minute,
                       count(*) AS last_day
                FROM plant_requests
                WHERE client_hash = %s
                  AND created_at > now() - interval '24 hours'
                  AND outcome <> 'rate_limited'
                """, (client,),
            )
            row = await cur.fetchone()
            if row["last_minute"] >= per_minute or row["last_day"] >= per_day:
                await cur.execute("INSERT INTO plant_requests (client_hash, outcome) VALUES (%s, 'rate_limited')", (client,))
                return None
            await cur.execute("INSERT INTO plant_requests (client_hash, outcome) VALUES (%s, 'pending') RETURNING id", (client,))
            return (await cur.fetchone())["id"]
        return self._run(transaction, deadline)

    def claim_model_call(self, request_id: int, daily_cap: int, *, deadline: Deadline | None = None) -> bool:
        async def transaction(cur):
            await cur.execute("SELECT pg_advisory_xact_lock(hashtext('plants-daily-cap'))")
            await cur.execute(f"SELECT count(*) AS n FROM plant_requests WHERE model_ms IS NOT NULL AND created_at >= {MELBOURNE_DAY_START}")
            if (await cur.fetchone())["n"] >= daily_cap:
                await cur.execute("UPDATE plant_requests SET outcome = 'rate_limited' WHERE id = %s", (request_id,))
                return False
            await cur.execute("UPDATE plant_requests SET model_ms = 0 WHERE id = %s", (request_id,))
            return True
        return self._run(transaction, deadline)

    def finish(self, request_id: int, outcome: str, model_ms: int | None = None,
               tokens_in: int | None = None, tokens_out: int | None = None, *, deadline: Deadline | None = None) -> None:
        async def transaction(cur):
            await cur.execute(
                """
                UPDATE plant_requests
                SET outcome = %s, model_ms = COALESCE(%s, model_ms), tokens_in = %s, tokens_out = %s
                WHERE id = %s
                """, (outcome, model_ms, tokens_in, tokens_out, request_id),
            )
        self._run(transaction, deadline)

    def cache_get(self, key: str, ttl_hours: int, *, deadline: Deadline | None = None) -> list[dict] | None:
        async def transaction(cur):
            await cur.execute(
                "SELECT response FROM plant_cache WHERE cache_key = %s AND created_at > now() - make_interval(hours => %s)",
                (key, ttl_hours),
            )
            row = await cur.fetchone()
            return row["response"] if row else None
        return self._run(transaction, deadline)

    def cache_set(self, key: str, response: list[dict], *, deadline: Deadline | None = None) -> None:
        async def transaction(cur):
            await cur.execute(
                """
                INSERT INTO plant_cache (cache_key, response) VALUES (%s, %s::jsonb)
                ON CONFLICT (cache_key) DO UPDATE SET response = EXCLUDED.response, created_at = now()
                """, (key, json.dumps(response)),
            )
            await cur.execute("DELETE FROM plant_cache WHERE created_at < now() - interval '7 days'")
        self._run(transaction, deadline)
