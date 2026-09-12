"""Serves the pre-built Grey-to-Green GeoJSON exports for the Explore page's
canopy layer.

These files are NOT generated at request time. They're produced offline, one
pilot area at a time, by engine/build_grey_to_green.py against Vicmap +
Overpass data (see that script and engine/grey_to_green.py's module
docstrings for the method). This module only reads what's already on disk
under engine/data/grey_to_green/ and serves it -- adding a new area means
re-running the CLI script and committing the new .geojson file plus the
updated manifest.json, same as any other static content. Vercel's serverless
functions only see what's in the deployment, so these files (data,
not code) must be committed to the repo for the API to have anything to serve
in production -- they are deliberately not in .gitignore.
"""
import json
from pathlib import Path

from fastapi import HTTPException

DATA_DIR = Path(__file__).resolve().parents[1] / "engine" / "data" / "grey_to_green"
MANIFEST_PATH = DATA_DIR / "manifest.json"


def list_areas() -> list[dict]:
    """Metadata for every pre-built area: {area, bbox, streetCount,
    meanGreenRate, generatedAt}. Deliberately NOT the full GeoJSON, so the
    frontend can cheaply check pilot coverage -- e.g. "is the address the
    user searched inside a covered area, or should I fall back to the
    suburb-level canopy figure from context.json" -- without downloading
    every dataset just to read its bbox."""
    if not MANIFEST_PATH.exists():
        return []
    return json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))


def load_area(area: str) -> dict:
    """The full FeatureCollection for one pilot area, straight off disk.

    `area` comes from the URL path, so resolve it to a bare filename
    (Path(...).name strips any `../` or drive/absolute-path component)
    before touching the filesystem.
    """
    safe_name = Path(area).name
    path = DATA_DIR / f"{safe_name}.geojson"
    if not path.exists():
        raise HTTPException(status_code=404, detail=f"No Grey-to-Green data for area {area!r} yet")
    return json.loads(path.read_text(encoding="utf-8"))
