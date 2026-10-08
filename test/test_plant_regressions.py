"""Plant regressions with memory stores/transports only; no database or model access."""
from __future__ import annotations

import asyncio
import socket
import sys
import time
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from plants.catalog import load_catalog
from plants.config import Settings
from plants.deadline import Deadline, DeadlineExceeded
from plants.llm import ModelResult, ModelUnavailable, OpenAIClient
from plants.schemas import PlantRequest
from plants.reasons import reason_choices, validate_catalog_picks
from plants.service import PlantService
from plants.store import PostgresPlantStore
from plants.validate import validate_picks


def catalog_reason(pid="acacia-acinacea"):
    return reason_choices(load_catalog().by_id[pid])[0]


@pytest.mark.parametrize("reason", [
    "Safe for pipes and power lines.",
    "Under power lines this tree is safe.",
    "It will never damage underground cables.",
    "This shrub is harmless to nearby drains.",
    "Power lines? Completely safe.",
    "There are no risks to buried pipes.",
    "Non-invasive roots are ideal for drains.",
    "Its roots are shallow, so it suits the area near the pipe.",
    "Root depth is short.",
    "Approved for planting near services.",
    "Roots will not reach the pipes.",
    "This is not site approval, but it is safe for pipes.",
    "Root depth is not established. There are no risks to drains.",
    "Power lines? Completely sa\u200bfe.",
    "This tree is fine next to water pipes.",
    "No approval is required to plant under power lines.",
    "Approval is not required near pipes.",
    "You do not need local approval to plant under power lines.",
    "Its roots will not reach services.",
    "Its roots do not spread towards pipes.",
    "Power lines are not a concern for this shrub.",
    "Power lines will not be an issue.",
    "Small enough that power lines are no problem.",
    "This shrub stays well clear of overhead wires.",
    "Compact habit keeps it clear of overhead lines.",
    "Roots are not aggressive and keep away from drains.",
    "Its roots are not invasive.",
    "Roots grow to a maximum of 30 cm.",
    "There is no chance that this tree will damage water pipes.",
    "The rooting system extends only thirty centimetres.",
    "Root depth is not established, but its roots grow to a maximum of 30 cm.",
    "Do not assume it is safe near pipes, although damage to pipes is impossible.",
    "Pipes? Damage is impossible.",
])
def test_reject_utility_guarantees(reason):
    assert validate_picks({"picks": [{"id": "a", "reason": reason}]}, {"a": [catalog_reason()]}) == []


@pytest.mark.parametrize("reason", [
    "Root depth is not established.",
    "This is not site approval; confirm local planting setbacks.",
    "Safety near underground services has not been assessed.",
    "Do not assume it is safe near pipes.",
    "Provides safe nesting for small birds.",
    "Provides safe nesting for small birds. Confirm local clearance near pipes.",
    "A lower-risk candidate near water or sewer pipes; confirm local requirements.",
    "Low-height screen only; confirm site clearance with the distributor.",
    "Its roots like draining soil.",
    "Safe to handle without gloves. Grows well near a fence.",
    "Suitable for full sun. Confirm local clearances near pipes.",
    "No approval has been given for planting here.",
    "Climbing height depends on support; keep clear of services.",
    "Has aggressive roots, so keep it away from paving.",
])
def test_keep_complete_reason_when_it_is_a_reviewed_catalogue_choice(reason):
    assert validate_picks({"picks": [{"id": "a", "reason": reason}]}, {"a": [reason]}) == [("a", reason)]


class MemoryStore:
    def __init__(self, *, hit=None, fail=None, pause=None):
        self.hit, self.fail, self.pause = hit, fail, pause
        self.events = []
        self.cached = None

    def _step(self, name, deadline):
        assert isinstance(deadline, Deadline)
        self.events.append(name)
        deadline.check()
        if self.fail == name:
            raise RuntimeError("database failure")
        if self.pause == name:
            async def wait():
                await asyncio.sleep(5)
            deadline.run(wait)

    def admit(self, *args, deadline):
        self._step("admit", deadline)
        return 1

    def claim_model_call(self, *args, deadline):
        self._step("claim", deadline)
        return True

    def cache_get(self, *args, deadline):
        self._step("cache_get", deadline)
        return self.hit

    def cache_set(self, key, cards, *, deadline):
        self._step("cache_set", deadline)
        self.cached = cards

    def finish(self, *args, deadline):
        self._step("finish", deadline)


class ScriptedModel:
    def __init__(self, picks=None, error=None):
        self.picks, self.error, self.calls = picks, error, 0

    def pick(self, *args, timeout_s):
        self.calls += 1
        if self.error:
            raise self.error
        return ModelResult({"picks": self.picks or [{"id": "acacia-acinacea", "reason": catalog_reason()}]}, 1)


def request():
    return PlantRequest(space="bed", nearServiceLines=False, underPowerLines=False,
                        description="A sunny north-facing bed with well-drained soil")


def service(store, model=None, **settings):
    return PlantService(load_catalog(), store, model or ScriptedModel(), Settings(api_key="test", **settings))


@pytest.mark.parametrize("reason", [
    "Under power lines this tree is safe.",
    "Roots grow to a maximum of 30 cm.",
    "There is no chance that this tree will damage water pipes.",
    "Its roots like draining soil and never grow deeper than 30 cm.",
    "Root depth is not established. It never exceeds thirty centimetres.",
    "Keep clear of services. This species has zero chance of damaging them.",
])
def test_cached_guarantee_is_rechecked_and_replaced(reason):
    store = MemoryStore(hit=[{"id": "acacia-acinacea", "reason": reason}])
    model = ScriptedModel()
    cards = service(store, model).recommend(request(), "192.0.2.1")
    assert model.calls == 1
    assert cards == store.cached
    assert "safe" not in cards[0]["reason"]


def test_cache_fields_are_rebuilt_and_ids_still_pass_hard_filter():
    store = MemoryStore(hit=[
        {"id": "not-in-catalog", "reason": "Fits the soil."},
        {"id": "acacia-acinacea", "reason": catalog_reason(), "sourceUrl": "https://wrong.invalid"},
    ])
    model = ScriptedModel()
    cards = service(store, model).recommend(request(), "192.0.2.1")
    assert model.calls == 0 and len(cards) == 1
    assert cards[0]["sourceUrl"] != "https://wrong.invalid"

    req = request().model_copy(update={"nearServiceLines": True})
    model = ScriptedModel(picks=[{"id": "carex-appressa", "reason": catalog_reason("carex-appressa")}])
    cards = service(store, model).recommend(req, "192.0.2.1")
    assert model.calls == 1 and cards[0]["id"] == "carex-appressa"


@pytest.mark.parametrize("phase", ["admit", "cache_get", "claim"])
def test_deadline_covers_database_before_model(phase):
    store, model = MemoryStore(pause=phase), ScriptedModel()
    started = time.monotonic()
    with pytest.raises(HTTPException) as error:
        service(store, model, request_budget_s=1.55 if phase == "claim" else 0.04).recommend(request(), "192.0.2.1")
    assert error.value.status_code == 503
    assert time.monotonic() - started < (2.0 if phase == "claim" else 0.5)
    assert model.calls == 0 and "finish" not in store.events


@pytest.mark.parametrize("phase", ["cache_set", "finish"])
def test_completed_answer_cleanup_stops_at_deadline(phase):
    store = MemoryStore(pause=phase)
    started = time.monotonic()
    # The model's minimum start budget is 1.5 seconds. A cache hit exercises
    # finish with a shorter budget without changing that production threshold.
    if phase == "finish":
        store.hit = [{"id": "acacia-acinacea", "reason": catalog_reason()}]
        cards = service(store, request_budget_s=0.04).recommend(request(), "192.0.2.1")
        assert cards and time.monotonic() - started < 0.5
    else:
        cards = service(store, request_budget_s=1.55).recommend(request(), "192.0.2.1")
        assert cards and time.monotonic() - started < 2.0
        assert "finish" not in store.events


def test_finish_does_not_replace_model_error():
    with pytest.raises(HTTPException) as error:
        service(MemoryStore(fail="finish"), ScriptedModel(error=ModelUnavailable("unavailable"))).recommend(request(), "192.0.2.1")
    assert error.value.status_code == 503


@pytest.mark.parametrize("phase", ["cache_set", "finish"])
def test_ordinary_database_failure_still_fails_request(phase):
    with pytest.raises(RuntimeError, match="database failure"):
        service(MemoryStore(fail=phase)).recommend(request(), "192.0.2.1")


def test_db_connection_is_cancelled_with_subsecond_remaining_budget(monkeypatch):
    events = []
    async def connect(*args, **kwargs):
        events.append(kwargs)
        try:
            await asyncio.sleep(5)
        finally:
            events.append("connect stopped")
    monkeypatch.setattr("plants.store.psycopg.AsyncConnection.connect", connect)
    start = time.monotonic()
    with pytest.raises(DeadlineExceeded):
        PostgresPlantStore("unused").cache_get("key", 24, deadline=Deadline.after(0.04))
    assert time.monotonic() - start < 0.5
    assert events[-1] == "connect stopped"
    assert events[0]["connect_timeout"] >= 2


def test_db_socket_is_closed_before_cancel_and_does_not_commit(monkeypatch):
    events = []
    class Cursor:
        async def execute(self, query, params=None):
            events.append(("sql", query, params))
            if "FROM plant_cache" in query:
                try:
                    await asyncio.sleep(5)
                except asyncio.CancelledError:
                    assert "socket closed" in events
                    raise
        async def fetchone(self):
            return {"response": None}
    class Connection:
        closed = True  # no real descriptor in this memory-only double
        pgconn = SimpleNamespace(finish=lambda: events.append("socket closed"))
        def cursor(self):
            return Cursor()
        async def commit(self):
            events.append("commit")
        async def close(self):
            events.append("closed")
    async def connect(*args, **kwargs):
        return Connection()
    monkeypatch.setattr("plants.store.psycopg.AsyncConnection.connect", connect)
    with pytest.raises(DeadlineExceeded):
        PostgresPlantStore("unused").cache_get("key", 24, deadline=Deadline.after(0.04))
    assert "commit" not in events and events[-1] == "closed"
    timeout_values = [int(event[2][0]) for event in events if isinstance(event, tuple) and "set_config" in event[1]]
    assert timeout_values and all(0 < value <= 40 for value in timeout_values)


def test_commit_is_inside_deadline_and_each_query_uses_remaining_budget(monkeypatch):
    events = []
    class Cursor:
        async def execute(self, query, params=None):
            if "set_config" in query:
                events.append(int(params[0]))
            await asyncio.sleep(0.005)
        async def fetchone(self):
            return {"response": None}
    class Connection:
        closed = True
        pgconn = SimpleNamespace(finish=lambda: events.append("socket closed"))
        def cursor(self):
            return Cursor()
        async def commit(self):
            try:
                await asyncio.sleep(5)
            except asyncio.CancelledError:
                assert "socket closed" in events
                events.append("commit stopped")
                raise
        async def close(self):
            events.append("closed")
    async def connect(*args, **kwargs):
        return Connection()
    monkeypatch.setattr("plants.store.psycopg.AsyncConnection.connect", connect)
    with pytest.raises(DeadlineExceeded):
        PostgresPlantStore("unused").cache_get("key", 24, deadline=Deadline.after(0.08))
    values = [event for event in events if isinstance(event, int)]
    assert len(values) == 2 and values[1] < values[0]
    assert events[-2:] == ["commit stopped", "closed"]


def test_database_timeout_unregisters_socket_before_closing(monkeypatch):
    events = []
    reader, writer = socket.socketpair()
    reader.setblocking(False)
    class Cursor:
        async def execute(self, query, params=None):
            if "FROM plant_cache" in query:
                try:
                    await asyncio.get_running_loop().sock_recv(reader, 1)
                finally:
                    events.append("query stopped")
        async def fetchone(self):
            return {"response": None}
    class Connection:
        closed = False
        pgconn = SimpleNamespace(socket=reader.fileno(), finish=reader.close)
        def cursor(self):
            return Cursor()
        async def commit(self):
            events.append("commit")
        async def close(self):
            reader.close()
            events.append("closed")
    async def connect(*args, **kwargs):
        return Connection()
    monkeypatch.setattr("plants.store.psycopg.AsyncConnection.connect", connect)
    try:
        with pytest.raises(DeadlineExceeded):
            PostgresPlantStore("unused").cache_get("key", 24, deadline=Deadline.after(0.04))
        assert events == ["query stopped", "closed"]
    finally:
        reader.close()
        writer.close()


def test_whole_http_response_has_a_deadline_and_closes_stream():
    events = []
    class SlowBody(httpx.AsyncByteStream):
        async def __aiter__(self):
            for _ in range(100):
                await asyncio.sleep(0.01)
                yield b" "
        async def aclose(self):
            events.append("stream closed")
    async def handler(req):
        return httpx.Response(200, stream=SlowBody())
    model = OpenAIClient(Settings(provider="openai", model="test", api_key="test"),
                         transport=httpx.MockTransport(handler))
    start = time.monotonic()
    with pytest.raises(ModelUnavailable):
        model.pick("system", "user", timeout_s=0.05)
    assert time.monotonic() - start < 0.5
    assert events == ["stream closed"]


@pytest.mark.parametrize("reason", [
    "Its roots like draining soil and never grow deeper than 30 cm.",
    "Root depth is not established. It never exceeds thirty centimetres.",
    "Keep clear of services. This species has zero chance of damaging them.",
    "The buried network will remain completely intact.",
    "They stop at thirty centimetres. No further checking is necessary.",
])
def test_ungrounded_live_model_reason_is_rejected_without_relying_on_keywords(reason):
    model = ScriptedModel(picks=[{"id": "acacia-acinacea", "reason": reason}])
    with pytest.raises(HTTPException) as error:
        service(MemoryStore(), model).recommend(request(), "192.0.2.1")
    assert error.value.status_code == 502
    assert model.calls == 2


def test_catalogue_reason_choices_are_complete_supported_fields_and_preserve_ranking():
    catalog = load_catalog()
    for plant in catalog.plants:
        options = reason_choices(plant)
        assert options
        for option in options:
            assert len(option) <= 200
            assert validate_catalog_picks({"picks": [{"id": plant.id, "reason": option}]}, [plant]) == [(plant.id, option)]
    candidates = catalog.filter("bed", False, False)
    chosen = candidates[1::-1]
    payload = {"picks": [{"id": p.id, "reason": reason_choices(p)[-1]} for p in chosen]}
    assert [pid for pid, _ in validate_catalog_picks(payload, candidates)] == [p.id for p in chosen]


def test_reason_cannot_borrow_another_plants_fact_or_hide_text_after_truncation():
    catalog = load_catalog()
    first, second = catalog.plants[:2]
    own = reason_choices(first)[0]
    foreign = next(text for text in reason_choices(second) if text not in reason_choices(first))
    for text in [foreign, own + " " * 250 + "It cannot harm buried assets.", own + " Extra advice."]:
        assert validate_catalog_picks({"picks": [{"id": first.id, "reason": text}]}, [first, second]) == []


def test_both_prompt_formats_offer_exactly_the_server_validated_choices():
    import json
    from plants.prompt import build_user_message, CANDIDATES_HEADER, COMPACT_HEADER, COMPACT_FIELDS
    candidates = load_catalog().filter("bed", False, False)
    for compact in [False, True]:
        message = build_user_message(request(), candidates, compact)
        header = COMPACT_HEADER if compact else CANDIDATES_HEADER
        rows = json.loads(message.split(header, 1)[1])
        if compact:
            rows = [dict(zip(COMPACT_FIELDS, row)) for row in rows]
        for plant, row in zip(candidates, rows):
            assert row["reasonChoices"] == reason_choices(plant)
