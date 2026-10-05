"""Backend API tests for Grow Melbourne (TC-14 to TC-20 in the test report).

What is tested
    The four endpoints in backend/server/main.py, mainly POST /api/reports: whether it
    accepts a good report, rejects bad input, and fails cleanly when the database is down.

How it is tested
    The tests import the real FastAPI app and call it with FastAPI's TestClient, so the
    request validation, error handling and scoring are the code that runs in production.
    Only the storage is replaced: STORE is swapped for FakeStore, an in-memory copy of
    PostgresReportStore. That means
      - no PostgreSQL is needed and nothing is written to the production database;
      - each test starts with an empty store and can inspect exactly what was saved;
      - a test can make the "database" fail on purpose to check the outage behaviour.

Run from the repository root:
    pip install -r backend/requirements.txt pytest httpx
    pytest test/test_api.py -v

TC-19 and TC-20 currently fail. They describe checks the API should make but does not yet.
"""
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

import pytest

# Make `server` importable as a package, the same way backend/api/index.py does.
BACKEND = Path(__file__).resolve().parents[1] / "backend"
sys.path.insert(0, str(BACKEND))

# main.py refuses to start without DATABASE_URL. The value is never used, because every
# test replaces STORE before a request reaches the database.
os.environ.setdefault("DATABASE_URL", "postgresql://unused/for-tests")

from fastapi.testclient import TestClient  # noqa: E402

from server import main  # noqa: E402


class FakeStore:
    """In-memory stand-in for PostgresReportStore, with the same four methods.

    `reports` and `supports` hold what the API saved, so tests can assert on them.
    Setting `fail = True` makes every method raise, as a lost database connection would.
    """

    def __init__(self):
        self.reports = []
        self.supports = set()
        self.fail = False

    def _check(self):
        if self.fail:
            raise ConnectionError("database unreachable")

    def add_report(self, report):
        self._check()
        self.reports.append(report)
        return f"GM-{len(self.reports):04d}"

    def snapshot(self, days):
        self._check()
        counts = {}
        for spot_id, _ in self.supports:
            counts[spot_id] = counts.get(spot_id, 0) + 1
        return list(self.reports), counts

    def add_support(self, spot_id, client):
        self._check()
        added = (spot_id, client) not in self.supports
        self.supports.add((spot_id, client))
        return added, sum(spot == spot_id for spot, _ in self.supports)

    def remove_support(self, spot_id, client):
        self._check()
        removed = (spot_id, client) in self.supports
        self.supports.discard((spot_id, client))
        return removed, sum(spot == spot_id for spot, _ in self.supports)


@pytest.fixture
def store(monkeypatch):
    """A fresh, empty FakeStore installed as the app's STORE for one test."""
    fake = FakeStore()
    monkeypatch.setattr(main, "STORE", fake)
    return fake


@pytest.fixture
def client():
    """HTTP client for the app. raise_server_exceptions=False makes an unhandled error
    come back as a 500 response, which is what a real browser would receive."""
    return TestClient(main.app, raise_server_exceptions=False)


# A report exactly as the frontend sends it for a pin in Clayton. Tests copy it and
# change one field at a time, so any rejection is caused by that field alone.
VALID = {"lat": -37.915, "lng": 145.129, "street": "Clayton Rd", "reason": "Empty nature strip", "suburbKey": "clayton"}


def test_TC14_valid_report_returns_reference(store, client):
    """TC-14 Valid report is saved.

    How: POST the unchanged VALID report.
    Expect: 200 with the first reference, GM-0001. The browser only sends a suburbKey,
    so the server must fill in the suburb name and council from its own data, and set
    the report time from its own clock.
    """
    r = client.post("/api/reports", json=VALID)

    assert r.status_code == 200 and r.json()["reference"] == "GM-0001"
    saved = store.reports[0]
    assert saved["suburb"] == "Clayton" and saved["council"] == "Monash"
    assert saved["at"].startswith(str(datetime.now(timezone.utc).year))


@pytest.mark.parametrize("field,value", [
    ("lat", -36.0),    # north of Greater Melbourne (limit is -37.45)
    ("lat", -38.7),    # south, out in Bass Strait (limit is -38.6)
    ("lng", 144.0),    # west of the bounding box (limit is 144.15)
    ("lng", 146.0),    # east of the bounding box (limit is 145.65)
    ("lat", "abc"),    # not a number at all
])
def test_TC15_out_of_range_or_invalid_coordinates_rejected(store, client, field, value):
    """TC-15 Coordinates outside Greater Melbourne, or not numbers, are refused.

    How: run once per row above, replacing lat or lng in VALID with the bad value.
    Expect: 422 from request validation every time, and nothing saved.
    """
    r = client.post("/api/reports", json={**VALID, field: value})

    assert r.status_code == 422 and store.reports == []


def test_TC16_unknown_suburb_rejected(store, client):
    """TC-16 A suburb the site does not cover is refused.

    How: POST VALID with suburbKey "atlantis", which is not in scoring/data/context.json.
    Expect: 400 "Unknown suburb", and nothing saved.
    """
    r = client.post("/api/reports", json={**VALID, "suburbKey": "atlantis"})

    assert r.status_code == 400 and store.reports == []


def test_TC17_missing_required_fields_rejected(store, client):
    """TC-17 A report missing any required field is refused.

    How: POST four reports, each a copy of VALID with one of lat, lng, reason or
    suburbKey removed. (street is optional, so it is not tested here.)
    Expect: 422 for all four, and nothing saved.
    """
    for field in ("lat", "lng", "reason", "suburbKey"):
        body = {k: v for k, v in VALID.items() if k != field}
        assert client.post("/api/reports", json=body).status_code == 422, field

    assert store.reports == []


def test_TC18_database_down_returns_error(store, client):
    """TC-18 A database outage is reported as an error, never hidden.

    How: set store.fail so every storage call raises, then load the map data
    (GET /api/spots) and submit a valid report.
    Expect: both return 500. The service has no offline fallback by design, so the
    frontend can show "not answering" instead of stale or empty data.
    """
    store.fail = True

    assert client.get("/api/spots").status_code == 500
    assert client.post("/api/reports", json=VALID).status_code == 500


def test_TC19_reason_outside_the_nine_categories_rejected(store, client):
    """TC-19 Only the nine report reasons offered in the UI are accepted.  [currently fails]

    How: POST VALID with reason "<script>alert(1)</script>", which a user can only send
    by calling the API directly.
    Expect: 400 or 422. The frontend offers nine fixed reasons (data/reportReasons.ts),
    but the API only checks the length (1-80), so today it returns 200 and saves the text.
    """
    r = client.post("/api/reports", json={**VALID, "reason": "<script>alert(1)</script>"})

    assert r.status_code in (400, 422), f"accepted with {r.status_code}, stored {store.reports[-1]['reason']!r}"


def test_TC20_suburb_key_must_match_the_pin(store, client):
    """TC-20 The suburb must match where the pin is.  [currently fails]

    How: POST a pin in Werribee (-37.90, 144.66) with suburbKey "clayton", about 40 km
    away. The frontend works the suburb out from the pin, so a mismatch can only come
    from a direct API call.
    Expect: 400 or 422 (or the server corrects the suburb from the pin). Today it returns
    200 and files the report under Clayton / Monash, which skews that spot's score and the
    council the petition goes to.
    """
    r = client.post("/api/reports", json={**VALID, "lat": -37.90, "lng": 144.66, "suburbKey": "clayton"})

    assert r.status_code in (400, 422), f"accepted with {r.status_code}, stored under {store.reports[-1]['suburb']}"
