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

    def add_support(self, spot_id: str, client: str) -> tuple[bool, int]:
        ...

    def remove_support(self, spot_id: str, client: str) -> tuple[bool, int]:
        ...

class PostgresReportStore:
    def __init__(self, dsn: str):
        self.dsn = dsn

    def _connect(self):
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
            row["at"] = row["at"].astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

        return rows, counted

    def add_support(self, spot_id: str, client: str) -> tuple[bool, int]:
        """Whether this client was newly counted, and the total after this operation.
        Changes to one spot are serialised until the transaction commits."""
        with self._connect() as conn:
            with conn.cursor() as cur:
                self._lock_supports(cur, spot_id)
                cur.execute(
                    """
                    INSERT INTO spot_supports (spot_id, client_hash)
                    VALUES (%s, %s)
                    ON CONFLICT DO NOTHING
                    """,
                    (spot_id, client),
                )
                return cur.rowcount == 1, self._count(cur, spot_id)

    def remove_support(self, spot_id: str, client: str) -> tuple[bool, int]:
        with self._connect() as conn:
            with conn.cursor() as cur:
                self._lock_supports(cur, spot_id)
                cur.execute(
                    """
                    DELETE FROM spot_supports
                    WHERE spot_id = %s AND client_hash = %s
                    """,
                    (spot_id, client),
                )
                return cur.rowcount == 1, self._count(cur, spot_id)

    @staticmethod
    def _lock_supports(cur, spot_id: str):
        cur.execute(
            "SELECT pg_advisory_xact_lock(hashtext('spot-supports'), hashtext(%s))",
            (spot_id,),
        )

    @staticmethod
    def _count(cur, spot_id: str) -> int:
        cur.execute("SELECT COUNT(*) AS supports FROM spot_supports WHERE spot_id = %s", (spot_id,))
        return cur.fetchone()["supports"]
