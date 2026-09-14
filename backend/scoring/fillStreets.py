"""Fills in the street name for stored reports that were saved without one.

The site now sends the street with each report; this backfills older rows, or any
report that arrived while the address service was down. Needs DATABASE_URL, same as the API.

Run:  python backend/scoring/fillStreets.py
"""
import json
import os
import time
import urllib.parse
import urllib.request

import psycopg

NOMINATIM = "https://nominatim.openstreetmap.org/reverse"
# Nominatim refuses requests without an identifying user agent.
USER_AGENT = "GrowMelbourne/1.0 (grow-melbourne.com)"
TIMEOUT_SECONDS = 4
PAUSE_SECONDS = 1  # Nominatim allows one request a second


def street_name(lat: float, lng: float) -> str | None:
    """Nearest road name from OpenStreetMap, or None when nothing usable comes back."""
    query = urllib.parse.urlencode({"format": "jsonv2", "lat": lat, "lon": lng, "zoom": 17})
    request = urllib.request.Request(f"{NOMINATIM}?{query}", headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            address = json.load(response).get("address", {})
    except (OSError, ValueError):
        return None
    return address.get("road") or address.get("pedestrian") or None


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
