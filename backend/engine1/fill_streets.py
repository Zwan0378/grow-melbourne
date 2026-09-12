"""Fills in the street name for stored reports that were saved without one.

Run once after deploying reverse geocoding, then again whenever a report slipped
through with no street. Needs DATABASE_URL, same as the API.

Run:  python backend/engine1/fill_streets.py
"""
import os
import sys
import time
from pathlib import Path

import psycopg

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from server.geocode import street_name  # noqa: E402

PAUSE_SECONDS = 1  # Nominatim allows one request a second


def main():
    dsn = os.environ.get("DATABASE_URL")
    if not dsn:
        raise SystemExit("DATABASE_URL is not set")

    with psycopg.connect(dsn) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT id, lat, lng FROM reports WHERE street IS NULL ORDER BY id")
            rows = cur.fetchall()
            print(f"{len(rows)} reports without a street")
            filled = 0
            for report_id, lat, lng in rows:
                street = street_name(lat, lng)
                if street:
                    cur.execute("UPDATE reports SET street = %s WHERE id = %s", (street, report_id))
                    filled += 1
                print(f"  {report_id}: {street or 'no road found'}")
                time.sleep(PAUSE_SECONDS)
    print(f"filled {filled} of {len(rows)}")


if __name__ == "__main__":
    main()
