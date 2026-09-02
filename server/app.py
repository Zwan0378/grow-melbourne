"""HTTP layer for Grow Melbourne. Wraps the scoring engine in four endpoints.

Grow Melbourne 的 HTTP 层。把评分引擎包装成四个接口。
"""
import hashlib
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "engine"))

from score_engine import build_spots, load_context  # noqa: E402

from .store import JsonReportStore, PostgresReportStore, ReportStore  # noqa: E402

TTL_DAYS = 60
SALT = "grow-melbourne"
# Set GM_ALLOWED_ORIGINS to the real site when deploying. The default covers local dev only.
# 部署时把 GM_ALLOWED_ORIGINS 设成真实站点域名。默认值只覆盖本地开发。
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

STORE: ReportStore = (
    PostgresReportStore(DATABASE_URL)
    if DATABASE_URL
    else JsonReportStore(
        REPO / "server/data/reports.json",
        seed=REPO / "engine/seed_reports.json",
    )
)


class ReportDraft(BaseModel):
    lat: float = Field(ge=-38.6, le=-37.45)
    lng: float = Field(ge=144.15, le=145.65)
    reason: str = Field(min_length=1, max_length=80)
    suburbKey: str = Field(min_length=1, max_length=80)
    createdAt: str


def canonical_time(value: str) -> str:
    """Normalise a browser timestamp to the exact UTC format the engine parses.

    把浏览器传来的时间戳规范成引擎能解析的 UTC 格式。
    """
    try:
        stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        raise HTTPException(status_code=400, detail=f"Unreadable timestamp {value}")
    if stamp.tzinfo:
        stamp = stamp.astimezone(timezone.utc).replace(tzinfo=None)
    return stamp.strftime("%Y-%m-%dT%H:%M:%SZ")


def client_id(request: Request) -> str:
    """One-way hash used only to count a person once per spot. Never stored raw.

    单向哈希，只用于保证同一个人对同一地点只计一次。原始值从不存储。
    """
    raw = f"{SALT}:{request.client.host if request.client else ''}:{request.headers.get('user-agent', '')}"
    return hashlib.sha256(raw.encode()).hexdigest()[:32]


def current_spots() -> list[dict]:
    """Rebuild every spot from the stored reports. Nothing is cached: scores depend on today's date.

    每次都从存储的上报记录重建全部地点。不做缓存：分数依赖当天日期。
    """
    spots, _ = build_spots(STORE.all_reports(), CTX, ENVP, datetime.now(timezone.utc).replace(tzinfo=None), TTL_DAYS)
    counted = STORE.supports()
    for spot in spots:
        spot["supports"] += counted.get(spot["id"], 0)
    return spots


@app.get("/api/spots")
def list_spots():
    return current_spots()


@app.post("/api/reports")
def create_report(draft: ReportDraft):
    suburb = CTX.get(draft.suburbKey)
    if not suburb:
        raise HTTPException(status_code=400, detail=f"Unknown suburb {draft.suburbKey}")

    reference = STORE.add_report({
        "lat": draft.lat,
        "lng": draft.lng,
        "street": None,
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
