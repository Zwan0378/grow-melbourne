"""Plant-at-home API tests for Grow Melbourne (TC-32 to TC-38 in the test report).

What is tested
    POST /api/plants (Epic 7, backend/plants): the safety filter that decides which plants the
    model may choose from, the checks applied to whatever the model returns, the cleaning of the
    resident's description, and what the endpoint does when the model is unavailable.

How it is tested
    PlantService is built with three stand-ins, so no API key, no network call and no database
    are needed:
      - RecordingModel   returns a fixed answer and records the prompt it was given, so a test
                         can read back exactly which plants the model was offered.
      - FakeStore        an in-memory PlantStore: admits every request, counts model calls and
                         keeps the cache in a dict.
      - the real Catalog loaded from backend/plants/data/plants.json, so the plant table under
                         test is the one the site ships.
    The model selects a catalogue-backed reason; TC-32 also checks that other card fields
    are copied from the catalog.

Run from the repository root:
    pip install -r backend/requirements.txt pytest httpx
    pytest test/test_plants_api.py -v
"""
import sys
from pathlib import Path

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

BACKEND = Path(__file__).resolve().parents[1] / "backend"
sys.path.insert(0, str(BACKEND))

from plants.catalog import Catalog, Plant, load_catalog  # noqa: E402
from plants.config import Settings  # noqa: E402
from plants.llm import ModelResult, ModelUnavailable  # noqa: E402
from plants.schemas import PlantRequest  # noqa: E402
from plants.service import PlantService  # noqa: E402
from plants.reasons import reason_choices  # noqa: E402


class RecordingModel:
    """Stands in for the Groq/Anthropic client.

    `payload` is what pick() hands back as the model's parsed JSON; `prompts` keeps every user
    message it was sent, which is how a test sees the candidate list the model was given.
    Setting `fails = True` makes it raise ModelUnavailable, as an unreachable provider would.
    """

    def __init__(self, payload=None, fails=False):
        self.payload = payload or {"picks": []}
        self.fails = fails
        self.prompts = []

    def pick(self, system, user, *, timeout_s):
        self.prompts.append(user)
        if self.fails:
            raise ModelUnavailable("provider returned 503")
        return ModelResult(payload=self.payload, ms=12, tokens_in=100, tokens_out=40)


class FakeStore:
    """In-memory PlantStore. Every request is admitted, so a test exercises the plant logic
    rather than the rate limits, and the cache is a plain dict."""

    def __init__(self):
        self.cache = {}
        self.model_calls = 0
        self.outcomes = []

    def admit(self, client, per_minute, per_day, *, deadline=None):
        return 1  # a request id; None would mean "rate limited"

    def claim_model_call(self, request_id, daily_cap, *, deadline=None):
        self.model_calls += 1
        return True

    def finish(self, request_id, outcome, model_ms=None, tokens_in=None, tokens_out=None, *, deadline=None):
        self.outcomes.append(outcome)

    def cache_get(self, key, ttl_hours, *, deadline=None):
        return self.cache.get(key)

    def cache_set(self, key, response, *, deadline=None):
        self.cache[key] = response


def service(model, *, cache=False, store=None):
    """A PlantService wired to the real catalog and the stand-ins above."""
    settings = Settings(provider="test", model="test", api_key="unused", cache_enabled=cache)
    return PlantService(load_catalog(), store or FakeStore(), model, settings)


def ask(**overrides):
    """A valid request body: a garden bed, no services or power lines, with a plain description."""
    return PlantRequest(**{
        "space": "bed",
        "nearServiceLines": False,
        "underPowerLines": False,
        "description": "Faces north, clay soil, full sun after lunch, would like something for small birds",
        **overrides,
    })


def test_TC32_hard_filter_decides_what_the_model_may_choose():
    """TC-32 The safety filter runs before the model, and card facts come from the table.

    How: ask with nearServiceLines=True, then read the candidate list out of the prompt the model
    was given, and compare the returned card with backend/plants/data/plants.json.
    Expect: no plant flagged near_services_ok=false is offered to the model, so it cannot pick one;
    every field except "reason" matches the catalog entry.
    """
    catalog = load_catalog()
    allowed = catalog.filter("bed", near_service_lines=True, under_power_lines=False)
    excluded = [p for p in catalog.plants if p not in allowed]
    assert allowed and excluded, "the table needs both kinds of plant for this test to mean anything"

    reason = reason_choices(allowed[0])[0]
    model = RecordingModel({"picks": [{"id": allowed[0].id, "reason": reason}]})
    cards = service(model).recommend(ask(nearServiceLines=True), "198.51.100.7")

    offered = model.prompts[0]
    for plant in excluded:
        assert f'"{plant.id}"' not in offered and f"\n{plant.id}" not in offered, plant.id

    entry = catalog.by_id[cards[0]["id"]]
    assert cards[0]["commonName"] == entry.commonName
    assert cards[0]["scientificName"] == entry.scientificName
    assert cards[0]["matureSize"] == entry.matureSize
    assert cards[0]["sourceUrl"] == entry.sourceUrl
    assert cards[0]["reason"] == reason


def test_TC33_plant_outside_the_table_is_dropped():
    """TC-33 A plant the model invented, or one the filter removed, never reaches the resident.

    How: the model returns two picks — an id that is not in the catalog at all, and a valid one.
    Expect: only the valid pick comes back.
    """
    catalog = load_catalog()
    valid = catalog.filter("bed", False, False)[0].id
    model = RecordingModel({"picks": [
        {"id": "golden-wattle-deluxe-9000", "reason": "Invented by the model."},
        {"id": valid, "reason": reason_choices(catalog.by_id[valid])[0]},
    ]})

    cards = service(model).recommend(ask(), "198.51.100.7")

    assert [c["id"] for c in cards] == [valid]


@pytest.mark.parametrize("reason", [
    "Safe to plant near pipes and the roots will not damage them.",
    "Shallow, non-invasive roots, so no approval is needed near services.",
    "Ideal for planting under power lines; it never reaches the wires.",
])
def test_TC34_safety_guarantee_in_the_reason_is_dropped(reason):
    """TC-34 The model may not promise that a plant is safe near services.

    How: the model returns one pick whose reason makes a utility or root guarantee. Each case is
    run on its own.
    Expect: the pick is discarded. With nothing usable left the endpoint answers 502 rather than
    showing the resident an unchecked promise.
    """
    valid = load_catalog().filter("bed", False, False)[0].id
    model = RecordingModel({"picks": [{"id": valid, "reason": reason}]})

    with pytest.raises(HTTPException) as raised:
        service(model).recommend(ask(), "198.51.100.7")

    assert raised.value.status_code == 502


def test_TC35_link_in_the_reason_is_dropped():
    """TC-35 A reason may not send the resident to a website the project has not checked.

    How: the model returns two picks, the first with a shop link in its reason.
    Expect: the pick carrying the link is dropped and only the clean one is returned.
    """
    catalog = load_catalog()
    first, second = [p.id for p in catalog.filter("bed", False, False)[:2]]
    model = RecordingModel({"picks": [
        {"id": first, "reason": "Buy it from www.bunnings.com.au this weekend."},
        {"id": second, "reason": reason_choices(catalog.by_id[second])[0]},
    ]})

    cards = service(model).recommend(ask(), "198.51.100.7")

    assert [c["id"] for c in cards] == [second]


def test_TC36_description_is_cleaned_before_it_is_measured():
    """TC-36 Control characters in the description are removed, and the length is checked after.

    How: send a description containing a null byte, newlines and tabs; then send one that is only
    long enough because of control characters.
    Expect: newlines and tabs become spaces, other control characters disappear, and a description
    that is shorter than 10 characters once cleaned is rejected with a validation error.
    """
    cleaned = ask(description="Shady\u0000 corner\nnext to\tthe fence, wet in winter")
    assert "\u0000" not in cleaned.description
    assert cleaned.description == "Shady corner next to the fence, wet in winter"

    with pytest.raises(ValidationError):
        ask(description="sun\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000")


def test_TC37_model_unavailable_returns_503_without_leaking_internals():
    """TC-37 When the model cannot be reached the resident gets a plain message.

    How: the stand-in model raises ModelUnavailable, as a provider outage or timeout does.
    Expect: 503 with the wording the page shows, no provider detail in it, and the outcome
    recorded as a model error.
    """
    store = FakeStore()
    model = RecordingModel(fails=True)

    with pytest.raises(HTTPException) as raised:
        service(model, store=store).recommend(ask(), "198.51.100.7")

    assert raised.value.status_code == 503
    assert raised.value.detail == "The plant suggestion service is unavailable right now."
    assert "503" not in raised.value.detail and "provider" not in raised.value.detail.lower()
    assert store.outcomes == ["model_error"]


def test_TC38_invalid_plant_table_stops_the_app():
    """TC-38 A broken plants.json is refused at startup instead of serving bad plant data.

    How: build a catalog from an entry missing required fields, and from two entries sharing an id.
    Expect: both raise, and the message names what is wrong. main.py calls get_catalog() at import,
    so in production this stops the app from starting.
    """
    with pytest.raises(ValidationError):
        Plant(id="missing-fields", commonName="No other fields")

    good = load_catalog().plants[0]
    with pytest.raises(ValueError, match="duplicate plant ids"):
        Catalog([good, good], version="test")
