"""Test setup: a real Postgres (TEST_DATABASE_URL), a fake model, and a small plant table.

    createdb grow_melbourne_test
    TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/grow_melbourne_test pytest test/plants
"""
from __future__ import annotations

import json
import os
import re
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path

import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

BACKEND = Path(__file__).resolve().parents[2] / "backend"
sys.path.insert(0, str(BACKEND))

from plants.catalog import Catalog, Plant  # noqa: E402
from plants.config import Settings  # noqa: E402
from plants.llm import ModelResult, ModelUnavailable  # noqa: E402
from plants.router import get_service, router  # noqa: E402
from plants.service import PlantService  # noqa: E402
from plants.store import PostgresPlantStore  # noqa: E402

DSN = os.environ.get("TEST_DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/grow_melbourne_test")


@pytest.fixture(scope="session", autouse=True)
def schema():
    with psycopg.connect(DSN, autocommit=True) as conn:
        # schema.sql also creates the older tables without IF NOT EXISTS; only apply the Epic 7 part (idempotent).
        conn.execute((BACKEND / "schema.sql").read_text().split("-- Epic 7:", 1)[1].split("\n", 1)[1])


@pytest.fixture(autouse=True)
def clean_tables(schema):
    with psycopg.connect(DSN, autocommit=True) as conn:
        conn.execute("TRUNCATE plant_requests, plant_cache RESTART IDENTITY")


@pytest.fixture
def db():
    with psycopg.connect(DSN, autocommit=True, row_factory=psycopg.rows.dict_row) as conn:
        yield conn


def plant(pid, spaces=("bed",), near=True, power=True, **kw) -> Plant:
    return Plant(
        id=pid, commonName=kw.get("commonName", pid.title()), scientificName=kw.get("scientificName", pid.replace("-", " ").title()),
        matureSize="1–2 m tall, 1–2 m wide", lightAndSoil="Full sun; well-drained soil", wildlife="Food plant for birds.",
        plantingWindow="Autumn to spring", source="City of Test, Test guide (2020)", sourceUrl=f"https://example.gov.au/{pid}.pdf",
        lastChecked="2026-10-01", spaces=list(spaces), near_services_ok=near, under_powerlines_ok=power,
        notes=kw.get("notes", "tolerates clay and part shade"),
    )


def fixture_catalog() -> Catalog:
    plants = []
    for i in range(1, 7):      # six plants safe everywhere, all spaces
        plants.append(plant(f"safe-{i}", ("bed", "plot", "pots")))
    plants += [
        plant("tall-tree", ("bed",), near=False, power=False),                 # bed only, unsafe near lines
        plant("deep-roots", ("bed", "plot"), near=False, power=True),          # fine under wires, not near services
        plant("low-wide", ("bed", "plot"), near=True, power=False),            # fine near services, not under wires
        plant("pot-only", ("pots",), near=True, power=True),
    ]
    return Catalog(plants, "testversion")


@dataclass
class FakeLLM:
    """Scripted model. Each step is: 'first_n' (pick the first n candidates), a dict payload,
    or an Exception to raise. The last step repeats."""
    steps: list = field(default_factory=lambda: [("first_n", 4)])
    delay: float = 0.0
    calls: int = 0
    user_messages: list = field(default_factory=list)
    systems: list = field(default_factory=list)

    def pick(self, system, user, *, timeout_s):
        step = self.steps[min(self.calls, len(self.steps) - 1)]
        self.calls += 1
        self.user_messages.append(user)
        self.systems.append(system)
        if self.delay:
            time.sleep(self.delay)
        if isinstance(step, Exception):
            raise step
        if isinstance(step, tuple) and step[0] == "first_n":
            cands = parse_candidates(user)
            payload = {"picks": [{"id": c["id"], "reason": f"{c['commonName']} suits the spot you described."} for c in cands[: step[1]]]}
        else:
            payload = step
        return ModelResult(payload, ms=12, tokens_in=1500, tokens_out=120)


def parse_candidates(user_message: str) -> list[dict]:
    """The candidate rows the model was sent, as dicts keyed by the header's field names."""
    from plants.prompt import CANDIDATES_HEADER, COMPACT_FIELDS, COMPACT_HEADER
    if COMPACT_HEADER in user_message:
        rows = json.loads(user_message.split(COMPACT_HEADER, 1)[1])
        return [dict(zip(COMPACT_FIELDS, row)) for row in rows]
    return json.loads(user_message.split(CANDIDATES_HEADER, 1)[1])


def make_service(llm=None, catalog=None, **settings):
    s = Settings(**{"api_key": "test", "cache_enabled": False, **settings})
    return PlantService(catalog or fixture_catalog(), PostgresPlantStore(DSN), llm or FakeLLM(), s)


def make_client(service) -> TestClient:
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_service] = lambda: service
    return TestClient(app)


BODY = {"space": "bed", "nearServiceLines": False, "underPowerLines": False,
        "description": "Faces north, clay soil, full sun after lunch, would like something for small birds"}


def body(**kw):
    return {**BODY, **kw}


def last_row(db):
    return db.execute("SELECT * FROM plant_requests ORDER BY id DESC LIMIT 1").fetchone()


ENGLISH = re.compile(r"^[\x20-\x7E–—’‘“”]+$")
