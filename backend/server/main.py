"""HTTP layer for Grow Melbourne: reported locations, priority scores and support.

The scoring lives in backend/scoring. Grey-to-Green (Epic 4) runs in the browser from
the static files under frontend/public/canopy, so nothing for it lives here.
"""
import hashlib
import json
import logging
import math
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND))  # so `plants` (the Plant-at-home API, Epic 7) imports from backend/
sys.path.insert(0, str(BACKEND / "scoring"))

from scoreEngine import build_spots, load_context

from plants.catalog import get_catalog as get_plant_catalog
from plants.router import router as plants_router

from .store import PostgresReportStore, ReportStore

# the plant picker logs one line per request (outcome, model time, tokens); without this INFO is dropped
logging.basicConfig(level=logging.INFO)

TTL_DAYS = 60
SALT = "grow-melbourne"
# the reasons a report may carry, the same list as frontend/src/data/reportReasons.ts
REASON_SEP = " | "
MAX_REASONS = 4
REPORT_REASONS = frozenset({
    "No shade on the footpath",
    "School or childcare walking route",
    "Shopping strip or high street",
    "Playground or park needs shade",
    "Bus stop or station approach",
    "Car park with no canopy",
    "Empty nature strip",
    "Empty tree pit or stump",
    "Tree removed and not replaced",
})
SPOT_ID = re.compile(r"^cell_-?\d+_-?\d+$")
# a report must sit within this of its suburb's centre, the same limit the page picks a suburb by
NEAREST_LIMIT_KM = 6
ORIGINS = os.environ.get(
    "GM_ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
).split(",")

app = FastAPI(title="Grow Melbourne API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=ORIGINS,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["*"],
)

app.include_router(plants_router)  # POST /api/plants (Epic 7 "Plant at home")
get_plant_catalog()  # checks plants.json against plants.schema.json; the app refuses to start if it does not pass

CTX, ENVP = load_context()
# the council outlines the page files a report under, so the server can hold it to the same council
COUNCIL_SHAPES = json.loads((BACKEND / "scoring/data/councilShapes.json").read_text(encoding="utf-8"))["features"]
DATABASE_URL = os.environ.get("DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL is not set. The API needs a PostgreSQL connection.")

STORE: ReportStore = PostgresReportStore(DATABASE_URL)

class ReportDraft(BaseModel):
    lat: float = Field(ge=-38.6, le=-37.45)
    lng: float = Field(ge=144.15, le=145.65)
    street: str | None = Field(default=None, max_length=120)
    reason: str = Field(min_length=1, max_length=400)
    suburbKey: str = Field(min_length=1, max_length=80)

    @field_validator("reason")
    @classmethod
    def known_reasons(cls, value: str) -> str:
        """One to MAX_REASONS distinct reasons from the fixed list, stored in their canonical form."""
        reasons = [part.strip() for part in value.split("|")]
        if not 1 <= len(reasons) <= MAX_REASONS:
            raise ValueError(f"choose 1 to {MAX_REASONS} reasons")
        if len(set(reasons)) != len(reasons):
            raise ValueError("each reason once")
        unknown = [r for r in reasons if r not in REPORT_REASONS]
        if unknown:
            raise ValueError(f"unknown reason: {unknown[0]}")
        return REASON_SEP.join(reasons)

def now_utc() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)

def km_from(lat: float, lng: float, suburb: dict) -> float:
    """Distance to the suburb's centre, worked out the same way the page does."""
    return math.hypot((lng - suburb["lng"]) * 88, (lat - suburb["lat"]) * 111)

def in_ring(ring: list, lng: float, lat: float) -> bool:
    inside = False
    j = len(ring) - 1
    for i in range(len(ring)):
        (xi, yi), (xj, yj) = ring[i][:2], ring[j][:2]
        if (yi > lat) != (yj > lat) and lng < (xj - xi) * (lat - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside

def council_at(lat: float, lng: float) -> str | None:
    """The council whose outline holds the point, by the same test the page uses."""
    for feature in COUNCIL_SHAPES:
        geometry = feature["geometry"]
        polygons = [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]
        for polygon in polygons:
            if in_ring(polygon[0], lng, lat) and not any(in_ring(hole, lng, lat) for hole in polygon[1:]):
                return feature["properties"]["id"]
    return None

def client_hash(client: str) -> str:
    """One-way hash of the browser's random id, so a person counts once per spot.
    The id itself is never stored."""
    return hashlib.sha256(f"{SALT}:{client}".encode()).hexdigest()[:32]

def current_spots() -> list[dict]:
    """Rebuild every live spot from the stored reports. No cache: scores depend on today."""
    reports, counted = STORE.snapshot(TTL_DAYS)
    spots = build_spots(reports, CTX, ENVP, now_utc(), TTL_DAYS)
    for spot in spots:
        spot["supports"] += counted.get(spot["id"], 0)
    return spots

def seed_supports(spot_id: str) -> int:
    """The spot's support figure before any browser click, which build_spots gives on its own."""
    reports, _ = STORE.snapshot(TTL_DAYS)
    spots = build_spots(reports, CTX, ENVP, now_utc(), TTL_DAYS) if SPOT_ID.match(spot_id) else []
    spot = next((s for s in spots if s["id"] == spot_id), None)
    if not spot:
        raise HTTPException(status_code=404, detail=f"Unknown spot {spot_id}")
    return spot["supports"]

@app.get("/api/spots")
def list_spots():
    return current_spots()

@app.post("/api/reports")
def create_report(draft: ReportDraft):
    suburb = CTX.get(draft.suburbKey)
    if not suburb:
        raise HTTPException(status_code=400, detail=f"Unknown suburb {draft.suburbKey}")
    council_id = council_at(draft.lat, draft.lng)
    distance = km_from(draft.lat, draft.lng, suburb)
    if distance > NEAREST_LIMIT_KM or council_id != suburb["councilId"]:
        raise HTTPException(status_code=400, detail=f"Location is not in {suburb['name']}")
    nearest_distance = min(
        km_from(draft.lat, draft.lng, candidate)
        for candidate in CTX.values()
        if candidate["councilId"] == council_id
    )
    # Either nearest entity is valid on an exact tie; tolerate only floating-point rounding.
    if not math.isclose(distance, nearest_distance, rel_tol=0, abs_tol=1e-9):
        raise HTTPException(status_code=400, detail=f"Location is not in {suburb['name']}")

    reference = STORE.add_report({
        "lat": draft.lat,
        "lng": draft.lng,
        "street": draft.street,
        "suburb": suburb["name"],
        "suburbKey": draft.suburbKey,
        "council": suburb["councilName"],
        "supports": 0,
        "at": now_utc().strftime("%Y-%m-%dT%H:%M:%SZ"),
        "reason": draft.reason,
    })
    return {"reference": reference}

@app.post("/api/spots/{spot_id}/support")
def support_spot(spot_id: str, x_client_id: str = Header(min_length=1, max_length=64)):
    seed = seed_supports(spot_id)
    counted, total = STORE.add_support(spot_id, client_hash(x_client_id))
    return {"supports": seed + total, "alreadyCounted": not counted}

@app.delete("/api/spots/{spot_id}/support")
def withdraw_support(spot_id: str, x_client_id: str = Header(min_length=1, max_length=64)):
    seed = seed_supports(spot_id)
    _, total = STORE.remove_support(spot_id, client_hash(x_client_id))
    return {"supports": seed + total}
