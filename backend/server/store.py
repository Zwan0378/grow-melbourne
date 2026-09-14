"""Storage for resident reports and supports.

Swap in another database by implementing these four methods."""
from datetime import timezone
from typing import Protocol

import psycopg
from psycopg.rows import dict_row


class ReportStore(Protocol):
    def add_report(self, report: dict) -> str:
        ...

    def snapshot(self, days: int) -> tuple[list[dict], dict[str, int]]:
        ...

    def add_support(self, spot_id: str, client: str) -> bool:
        ...

    def remove_support(self, spot_id: str, client: str) -> bool:
        ...


class PostgresReportStore:
    def __init__(self, dsn: str):
        self.dsn = dsn

    def _connect(self):
        # A database that is down fails the request in seconds, not at the function's own limit.
        return psycopg.connect(self.dsn, row_factory=dict_row, connect_timeout=5)

    def add_report(self, report: dict) -> str:
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT pg_advisory_xact_lock(hashtext('reports-reference'))"
                )
                cur.execute(
                    """
                    SELECT COALESCE(
                        MAX(SUBSTRING(reference FROM 4)::BIGINT),
                        0
                    ) + 1 AS next_reference
                    FROM reports
                    """
                )
                number = cur.fetchone()["next_reference"]
                reference = f"GM-{number:04d}"

                cur.execute(
                    """
                    INSERT INTO reports (
                        reference,
                        lat,
                        lng,
                        street,
                        suburb,
                        suburb_key,
                        council,
                        reason,
                        reported_at,
                        baseline_supports
                    )
                    VALUES (
                        %(reference)s,
                        %(lat)s,
                        %(lng)s,
                        %(street)s,
                        %(suburb)s,
                        %(suburbKey)s,
                        %(council)s,
                        %(reason)s,
                        %(at)s,
                        %(supports)s
                    )
                    """,
                    {**report, "reference": reference},
                )
                return reference

    def snapshot(self, days: int) -> tuple[list[dict], dict[str, int]]:
        """Reports from the last `days` days, oldest first, and the support count per
        spot, read on one connection. Older reports have expired and would only be dropped."""
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT
                        lat,
                        lng,
                        street,
                        suburb,
                        suburb_key AS "suburbKey",
                        council,
                        baseline_supports AS supports,
                        reported_at AS at,
                        reason,
                        reference
                    FROM reports
                    WHERE reported_at > NOW() - make_interval(days => %s)
                    ORDER BY reported_at ASC
                    """,
                    (days,),
                )
                rows = cur.fetchall()
                cur.execute(
                    """
                    SELECT spot_id, COUNT(*) AS supports
                    FROM spot_supports
                    GROUP BY spot_id
                    """
                )
                counted = {row["spot_id"]: row["supports"] for row in cur.fetchall()}

        for row in rows:
            # reported_at is TIMESTAMPTZ, so the driver returns it in the session's
            # time zone. Convert to UTC first, or the "Z" below labels a local time
            # as UTC and every report looks older or newer than it is.
            row["at"] = row["at"].astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

        return rows, counted

    def add_support(self, spot_id: str, client: str) -> bool:
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO spot_supports (spot_id, client_hash)
                    VALUES (%s, %s)
                    ON CONFLICT DO NOTHING
                    """,
                    (spot_id, client),
                )
                return cur.rowcount == 1

    def remove_support(self, spot_id: str, client: str) -> bool:
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    DELETE FROM spot_supports
                    WHERE spot_id = %s AND client_hash = %s
                    """,
                    (spot_id, client),
                )
                return cur.rowcount == 1
