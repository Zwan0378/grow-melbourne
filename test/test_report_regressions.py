"""Report identity and support regressions. All storage is in memory; no database is contacted."""
import os
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND = Path(__file__).resolve().parents[1] / "backend"
sys.path.insert(0, str(BACKEND))
os.environ.setdefault("DATABASE_URL", "postgresql://unused/for-tests")

from scoring.scoreEngine import build_spots, load_context
from server import main
from server.store import PostgresReportStore


NOW = datetime(2026, 10, 4)
CTX, ENVP = load_context()


def report(key, lat, lng, street=None, supports=0):
    return {
        "lat": lat, "lng": lng, "suburbKey": key, "street": street,
        "suburb": "Stored name", "council": "Stored council",
        "supports": supports, "at": "2026-10-03T00:00:00Z",
        "reason": "Empty nature strip",
    }


def test_cross_council_cell_keeps_anchor_and_street_with_majority_identity():
    reports = [
        report("clayton", -37.92985, 145.12950),
        report("clayton--monash", -37.92975, 145.12875),
        report("clayton-south--kingston", -37.93015, 145.12915, "Kingston street", 8),
    ]
    [spot] = build_spots(reports, CTX, ENVP, NOW)

    assert spot["id"] == "cell_-28069_84847"
    assert spot["suburbKey"] == "clayton--monash"
    assert spot["council"] == "Monash"
    assert main.council_at(spot["lat"], spot["lng"]) == "monash"
    assert (spot["lat"], spot["lng"]) in [(r["lat"], r["lng"]) for r in reports[:2]]
    assert spot["street"] is None
    assert spot["reports"] == 3 and spot["supports"] == 8
    assert spot["reasons"] == {"Empty nature strip": 3}

    reports[0]["street"] = "Monash street"
    [spot] = build_spots(reports, CTX, ENVP, NOW)
    assert spot["street"] == "Monash street"


@pytest.mark.parametrize("old_key,current_key", [
    ("burwood-east--monash", "burwood-east--whitehorse"),
    ("eltham--banyule", "eltham--nillumbik"),
    ("narre-warren-east--casey", "narre-warren-east--yarra-ranges"),
])
def test_historical_keys_preserve_reports_and_join_current_identity(old_key, current_key):
    suburb = CTX[current_key]
    old = report(old_key, suburb["lat"], suburb["lng"], "Existing street", 7)
    current = {**old, "suburbKey": current_key}
    expected = build_spots([current], CTX, ENVP, NOW)

    assert build_spots([old], CTX, ENVP, NOW) == expected
    [combined] = build_spots([old, current], CTX, ENVP, NOW)
    assert combined["suburbKey"] == current_key
    assert combined["reports"] == 2 and combined["supports"] == 7
    assert old["suburbKey"] == old_key


class ReportMemoryStore:
    def __init__(self):
        self.reports = []

    def add_report(self, value):
        self.reports.append(value)
        return f"GM-{len(self.reports):04d}"


@pytest.fixture
def report_store(monkeypatch):
    store = ReportMemoryStore()
    monkeypatch.setattr(main, "STORE", store)
    return store


@pytest.mark.parametrize("key", ["clayton", "clayton--monash"])
def test_nearest_suburb_accepts_plain_and_qualified_keys(report_store, key):
    draft = main.ReportDraft(lat=-37.915, lng=145.129, suburbKey=key, reason="Empty nature strip")
    assert main.create_report(draft) == {"reference": "GM-0001"}
    assert report_store.reports[0]["suburb"] == "Clayton"


@pytest.mark.parametrize("key", ["mount-waverley--monash", "clayton-south--kingston"])
def test_report_rejects_wrong_entity_in_same_or_neighbouring_council(report_store, key):
    draft = main.ReportDraft(lat=-37.915, lng=145.129, suburbKey=key, reason="Empty nature strip")
    with pytest.raises(main.HTTPException) as exc:
        main.create_report(draft)
    assert exc.value.status_code == 400
    assert report_store.reports == []


def test_equally_nearest_entities_are_both_valid(monkeypatch, report_store):
    centre = CTX["clayton--monash"]
    candidates = {
        key: {**centre, "key": key, "lat": -37.915, "lng": lng}
        for key, lng in [("west--monash", 145.119), ("east--monash", 145.139)]
    }
    monkeypatch.setattr(main, "CTX", candidates)
    monkeypatch.setattr(main, "council_at", lambda lat, lng: "monash")
    for key in candidates:
        main.create_report(main.ReportDraft(
            lat=-37.915, lng=145.129, suburbKey=key, reason="Empty nature strip",
        ))
    assert len(report_store.reports) == 2


def test_nearest_suburb_still_has_to_be_within_six_km(monkeypatch, report_store):
    monkeypatch.setattr(main, "CTX", {"clayton": CTX["clayton"]})
    monkeypatch.setattr(main, "council_at", lambda lat, lng: "monash")
    with pytest.raises(main.HTTPException) as exc:
        main.create_report(main.ReportDraft(
            lat=-37.8, lng=145.129, suburbKey="clayton", reason="Empty nature strip",
        ))
    assert exc.value.status_code == 400
    assert report_store.reports == []


class SupportMemoryDatabase:
    """READ COMMITTED visibility with transaction-scoped advisory locks.

    Concurrent unlocked counts capture both snapshots before either transaction
    commits, reproducing the count race without using a real PostgreSQL server.
    """
    def __init__(self, rows=(), concurrent=False):
        self.rows = set(rows)
        self.guard = threading.Lock()
        self.spot_locks = {}
        self.starts = threading.Barrier(2) if concurrent else None
        self.unlocked_counts = threading.Barrier(2) if concurrent else None

    def connect(self):
        return SupportMemoryConnection(self)


class SupportMemoryConnection:
    def __init__(self, database):
        self.database = database
        self.added = set()
        self.removed = set()
        self.held_lock = None

    def __enter__(self):
        if self.database.starts:
            self.database.starts.wait(timeout=5)
        return self

    def __exit__(self, kind, value, traceback):
        try:
            if kind is None:
                with self.database.guard:
                    self.database.rows.difference_update(self.removed)
                    self.database.rows.update(self.added)
        finally:
            if self.held_lock:
                self.held_lock.release()

    def cursor(self):
        return SupportMemoryCursor(self)


class SupportMemoryCursor:
    def __init__(self, connection):
        self.connection = connection
        self.rowcount = 0
        self.total = None

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def execute(self, query, params):
        connection = self.connection
        database = connection.database
        if "pg_advisory_xact_lock" in query:
            with database.guard:
                lock = database.spot_locks.setdefault(params[0], threading.Lock())
            if not lock.acquire(timeout=5):
                raise TimeoutError("support transaction did not release its lock")
            connection.held_lock = lock
            return
        with database.guard:
            visible = (database.rows - connection.removed) | connection.added
            if "INSERT INTO spot_supports" in query:
                row = tuple(params)
                self.rowcount = int(row not in visible)
                connection.added.add(row)
            elif "DELETE FROM spot_supports" in query:
                row = tuple(params)
                self.rowcount = int(row in visible)
                connection.removed.add(row)
            elif "SELECT COUNT(*)" in query:
                self.total = sum(spot == params[0] for spot, _ in visible)
            else:
                raise AssertionError(f"Unexpected query: {query}")

    def fetchone(self):
        database = self.connection.database
        if database.unlocked_counts and self.connection.held_lock is None:
            database.unlocked_counts.wait(timeout=5)
        return {"supports": self.total}


@pytest.mark.parametrize("operation,initial,expected_counts,final_count", [
    ("add_support", (), [1, 2], 2),
    ("remove_support", (("cell_1_1", "a"), ("cell_1_1", "b")), [0, 1], 0),
])
def test_concurrent_support_changes_return_serialised_counts(
    monkeypatch, operation, initial, expected_counts, final_count,
):
    database = SupportMemoryDatabase(initial, concurrent=True)
    store = PostgresReportStore("unused")
    monkeypatch.setattr(store, "_connect", database.connect)
    with ThreadPoolExecutor(max_workers=2) as workers:
        results = list(workers.map(lambda client: getattr(store, operation)("cell_1_1", client), ["a", "b"]))
    assert all(changed for changed, _ in results)
    assert sorted(count for _, count in results) == expected_counts
    assert len(database.rows) == final_count


def test_support_repeat_and_withdraw_keep_the_tuple_contract(monkeypatch):
    database = SupportMemoryDatabase()
    store = PostgresReportStore("unused")
    monkeypatch.setattr(store, "_connect", database.connect)
    assert store.add_support("cell_1_1", "a") == (True, 1)
    assert store.add_support("cell_1_1", "a") == (False, 1)
    assert store.remove_support("cell_1_1", "a") == (True, 0)
    assert store.remove_support("cell_1_1", "a") == (False, 0)


def test_support_http_round_trip_preserves_baseline_and_repeat_counts(monkeypatch):
    database = SupportMemoryDatabase()
    store = PostgresReportStore("unused")
    existing = report("clayton--monash", -37.915, 145.129, supports=7)
    [spot] = build_spots([existing], CTX, ENVP, NOW)
    spot_id = spot["id"]
    monkeypatch.setattr(store, "_connect", database.connect)
    monkeypatch.setattr(store, "snapshot", lambda days: ([existing], {spot_id: len(database.rows)}))
    monkeypatch.setattr(main, "STORE", store)
    monkeypatch.setattr(main, "now_utc", lambda: NOW)
    with TestClient(main.app) as client:
        url = f"/api/spots/{spot_id}/support"
        headers = {"X-Client-Id": "one-resident"}
        assert client.post(url, headers=headers).json() == {"supports": 8, "alreadyCounted": False}
        assert client.post(url, headers=headers).json() == {"supports": 8, "alreadyCounted": True}
        assert client.get("/api/spots").json()[0]["supports"] == 8
        assert client.delete(url, headers=headers).json() == {"supports": 7}
        assert client.delete(url, headers=headers).json() == {"supports": 7}
        assert client.get("/api/spots").json()[0]["supports"] == 7
