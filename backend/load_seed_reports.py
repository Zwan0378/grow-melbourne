"""One-off local dev helper: load the 59 seed reports into a fresh database.

Run from backend/, after `schema.sql` has been applied and DATABASE_URL is set:

    python load_seed_reports.py

Not used by the running service — server/for_engine1/store.py and main.py never import this.
"""
import json
import os
from pathlib import Path

from server.for_engine1.store import PostgresReportStore

DATABASE_URL = os.environ.get("DATABASE_URL")
if not DATABASE_URL:
    raise SystemExit("DATABASE_URL is not set in this terminal session.")

store = PostgresReportStore(DATABASE_URL)

seed_path = Path(__file__).parent / "engine1" / "seed_reports.json"
data = json.loads(seed_path.read_text(encoding="utf-8"))
reports = data["reports"]

for i, report in enumerate(reports, start=1):
    reference = store.add_report(report)
    print(f"[{i}/{len(reports)}] inserted {reference} ({report['suburb']})")

print(f"Done: {len(reports)} reports loaded.")
