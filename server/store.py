"""Storage boundary. Swap in a database by implementing these five methods."""
import json
import threading
from datetime import timezone
from pathlib import Path
from typing import Protocol

import psycopg
from psycopg.rows import dict_row


class ReportStore(Protocol):
    def add_report(self, report: dict) -> str:
        ...

    def all_reports(self) -> list[dict]:
        ...

    def add_support(self, spot_id: str, client: str) -> bool:
        ...

    def remove_support(self, spot_id: str, client: str) -> bool:
        ...

    def supports(self) -> dict[str, int]:
        ...


class JsonReportStore:
    def __init__(self, path: Path, seed: Path | None = None):
        self.path = path
        self.lock = threading.Lock()
        if not path.exists():
            reports = json.loads(seed.read_text(encoding="utf-8"))["reports"] if seed else []
            self._write({"reports": reports, "supports": {}, "counter": len(reports)})

    def _read(self) -> dict:
        return json.loads(self.path.read_text(encoding="utf-8"))

    def _write(self, data: dict) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(json.dumps(data, indent=1), encoding="utf-8")

    def add_report(self, report: dict) -> str:
        with self.lock:
            data = self._read()
            data["counter"] += 1
            reference = f"GM-{data['counter']:04d}"
            data["reports"].append({**report, "reference": reference})
            self._write(data)
            return reference

    def all_reports(self) -> list[dict]:
        return self._read()["reports"]

    def add_support(self, spot_id: str, client: str) -> bool:
        with self.lock:
            data = self._read()
            seen = data.setdefault("supporters", {}).setdefault(spot_id, [])
            if client in seen:
                return False
            seen.append(client)
            data["supports"][spot_id] = data["supports"].get(spot_id, 0) + 1
            self._write(data)
            return True

    def remove_support(self, spot_id: str, client: str) -> bool:
        with self.lock:
            data = self._read()
            seen = data.setdefault("supporters", {}).setdefault(spot_id, [])
            if client not in seen:
                return False
            seen.remove(client)
            data["supports"][spot_id] = max(0, data["supports"].get(spot_id, 0) - 1)
            self._write(data)
            return True

    def supports(self) -> dict[str, int]:
        return self._read()["supports"]


class PostgresReportStore:
    def __init__(self, dsn: str):
        self.dsn = dsn

    def _connect(self):
        return psycopg.connect(self.dsn, row_factory=dict_row)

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

    def all_reports(self) -> list[dict]:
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
                    ORDER BY reported_at ASC
                    """
                )
                rows = cur.fetchall()

        for row in rows:
            # reported_at is TIMESTAMPTZ, so the driver returns it in the session's
            # time zone. Convert to UTC first, or the "Z" below labels a local time
            # as UTC and every report looks older or newer than it is.
            row["at"] = row["at"].astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

        return rows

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

    def supports(self) -> dict[str, int]:
        with self._connect() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT spot_id, COUNT(*) AS supports
                    FROM spot_supports
                    GROUP BY spot_id
                    """
                )
                rows = cur.fetchall()

        return {row["spot_id"]: row["supports"] for row in rows}
