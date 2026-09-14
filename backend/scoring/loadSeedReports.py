"""One-off local dev helper: load the 59 seed reports into a fresh database.

Run from backend/, after `schema.sql` has been applied and DATABASE_URL is set:

    python scoring/loadSeedReports.py

Not used by the running service; nothing in server/ imports this.
"""
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from server.store import PostgresReportStore  # noqa: E402

DATABASE_URL = os.environ.get("DATABASE_URL")
if not DATABASE_URL:
    raise SystemExit("DATABASE_URL is not set in this terminal session.")

store = PostgresReportStore(DATABASE_URL)

seed_path = Path(__file__).parent / "data" / "seedReports.json"
data = json.loads(seed_path.read_text(encoding="utf-8"))
reports = data["reports"]

for i, report in enumerate(reports, start=1):
    reference = store.add_report(report)
    print(f"[{i}/{len(reports)}] inserted {reference} ({report['suburb']})")

print(f"Done: {len(reports)} reports loaded.")
