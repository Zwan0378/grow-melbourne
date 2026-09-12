"""HTTP layer for Grow Melbourne. Wraps the scoring engine in seven endpoints."""
import hashlib
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND / "engine"))

from score_engine import build_spots, load_context  # noqa: E402

from .geocode import GeocodeServiceError, forward_geocode, street_name  # noqa: E402
from .grey_to_green import list_areas, load_area  # noqa: E402
from .store import PostgresReportStore, ReportStore  # noqa: E402

TTL_DAYS = 60
SALT = "grow-melbourne"
# Set GM_ALLOWED_ORIGINS to the live site URL when deploying. The default is local dev.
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

CTX, ENVP = load_context()
DATABASE_URL = os.environ.get("DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL is not set. The API needs a PostgreSQL connection.")

STORE: ReportStore = PostgresReportStore(DATABASE_URL)


class ReportDraft(BaseModel):
    lat: float = Field(ge=-38.6, le=-37.45)
    lng: float = Field(ge=144.15, le=145.65)
    reason: str = Field(min_length=1, max_length=80)
    suburbKey: str = Field(min_length=1, max_length=80)
    createdAt: str


def canonical_time(value: str) -> str:
    """Convert a browser timestamp to the UTC format the engine reads."""
    try:
        stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        raise HTTPException(status_code=400, detail=f"Unreadable timestamp {value}")
    if stamp.tzinfo:
        stamp = stamp.astimezone(timezone.utc).replace(tzinfo=None)
    return stamp.strftime("%Y-%m-%dT%H:%M:%SZ")


def client_id(request: Request) -> str:
    """One-way hash, so a person counts once per spot. Raw values are never stored."""
    raw = f"{SALT}:{request.client.host if request.client else ''}:{request.headers.get('user-agent', '')}"
    return hashlib.sha256(raw.encode()).hexdigest()[:32]


def current_spots() -> list[dict]:
    """Rebuild every spot from the stored reports. No cache: scores depend on today."""
    spots = build_spots(STORE.all_reports(), CTX, ENVP, datetime.now(timezone.utc).replace(tzinfo=None), TTL_DAYS)
    counted = STORE.supports()
    for spot in spots:
        spot["supports"] += counted.get(spot["id"], 0)
    return spots


@app.get("/api/spots")
def list_spots():
    return current_spots()


@app.get("/api/geocode")
def geocode(q: str):
    """Address search for the Explore page. One address at a time, interactive use only --
    see server/geocode.py's module docstring for why this can't be called in a loop."""
    query = q.strip()
    if not query:
        raise HTTPException(status_code=400, detail="q is required")

    try:
        result = forward_geocode(query)
    except GeocodeServiceError:
        raise HTTPException(status_code=502, detail="Geocoding service unavailable")

    if not result:
        raise HTTPException(status_code=404, detail=f"No address found for {query!r}")

    lat, lng, display_name = result
    return {"lat": lat, "lng": lng, "displayName": display_name}


@app.get("/api/grey-to-green/areas")
def grey_to_green_areas():
    """Which pilot areas have street-level Grey-to-Green data ready, and
    their bbox/stats -- so the frontend can tell whether the address someone
    searched falls inside coverage, or should fall back to the suburb-level
    canopy figure already in each spot's `context`. Static, offline-generated
    data -- see engine/build_grey_to_green.py."""
    return list_areas()


@app.get("/api/grey-to-green/{area}")
def grey_to_green_area(area: str):
    """The per-street GeoJSON for one pilot area (see /api/grey-to-green/areas
    for what's available and its bbox). 404 if that area hasn't been built
    yet. Static, offline-generated data -- see engine/build_grey_to_green.py."""
    return load_area(area)


@app.post("/api/reports")
def create_report(draft: ReportDraft):
    suburb = CTX.get(draft.suburbKey)
    if not suburb:
        raise HTTPException(status_code=400, detail=f"Unknown suburb {draft.suburbKey}")

    reference = STORE.add_report({
        "lat": draft.lat,
        "lng": draft.lng,
        "street": street_name(draft.lat, draft.lng),
        "suburb": suburb["name"],
        "suburbKey": draft.suburbKey,
        "council": suburb["councilName"],
        "supports": 0,
        "at": canonical_time(draft.createdAt),
        "reason": draft.reason,
    })
    return {"reference": reference}


@app.post("/api/spots/{spot_id}/support")
def support_spot(spot_id: str, request: Request):
    spot = next((s for s in current_spots() if s["id"] == spot_id), None)
    if not spot:
        raise HTTPException(status_code=404, detail=f"Unknown spot {spot_id}")

    counted = STORE.add_support(spot_id, client_id(request))
    return {"supports": spot["supports"] + (1 if counted else 0), "alreadyCounted": not counted}


@app.delete("/api/spots/{spot_id}/support")
def withdraw_support(spot_id: str, request: Request):
    spot = next((s for s in current_spots() if s["id"] == spot_id), None)
    if not spot:
        raise HTTPException(status_code=404, detail=f"Unknown spot {spot_id}")

    removed = STORE.remove_support(spot_id, client_id(request))
    return {"supports": spot["supports"] - (1 if removed else 0)}
