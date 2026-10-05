"""POST /api/plants."""
from __future__ import annotations

import os
from functools import lru_cache

from fastapi import APIRouter, Depends, Request

from .catalog import get_catalog
from .config import load_settings
from .llm import build_client
from .schemas import PlantCard, PlantRequest
from .service import PlantService
from .store import PostgresPlantStore

router = APIRouter()


@lru_cache(maxsize=1)
def get_service() -> PlantService:
    dsn = os.environ.get("DATABASE_URL")
    if not dsn:
        raise RuntimeError("DATABASE_URL is not set. The plant API needs a PostgreSQL connection.")
    settings = load_settings()
    return PlantService(get_catalog(), PostgresPlantStore(dsn), build_client(settings), settings)


def client_ip(request: Request) -> str:
    """The caller's IP, for rate limiting only. On Vercel the platform sets x-vercel-forwarded-for
    (not spoofable by the caller) and x-forwarded-for; locally there is just the socket address."""
    for header in ("x-vercel-forwarded-for", "x-forwarded-for"):
        value = request.headers.get(header)
        if value:
            return value.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


@router.post("/api/plants", response_model=list[PlantCard])
def find_plants(req: PlantRequest, request: Request, service: PlantService = Depends(get_service)):
    # Plain `def`: FastAPI runs it in a worker thread, so the blocking database and model calls
    # do not hold up the event loop.
    return service.recommend(req, client_ip(request))
