"""Epic 4, engine2: serves the pre-built Grey-to-Green GeoJSON exports for the Explore page's
canopy layer, plus a cheap request-time aggregation on top of them (the
neighbourhood score) -- see the module docstring split below for which is
which.

The per-street and canopy/park GeoJSON files are NOT generated at request
time. They're produced offline, one pilot area at a time, by
engine2/build_grey_to_green.py against Vicmap + Overpass data (see that
script and engine2/grey_to_green.py's module docstrings for the method).
This module only reads what's already on disk under
engine2/data/grey_to_green/ and serves it -- adding a new area means
re-running the CLI script and committing the new .geojson files plus the
updated manifest.json, same as any other static content. Vercel's serverless
functions only see what's in the deployment, so these files (data,
not code) must be committed to the repo for the API to have anything to serve
in production -- they are deliberately not in .gitignore.

neighborhood_score() is the one thing here that does any work at request
time: given an address's (lat, lng), it re-derives the area-weighted
Grey-to-Green score for that point from the already-precomputed per-street
data (engine2.grey_to_green.neighborhood_score_from_geojson) -- a cheap
coordinate transform + weighted average over numbers that are already
sitting in the exported GeoJSON, not a re-fetch of trees/OSM or a redo of
the corridor/canopy-union geometry. The expensive pipeline still only ever
runs offline.
"""
import json
import sys
from pathlib import Path

from fastapi import HTTPException

# Don't rely on main.py having already done this before importing this
# module (it does today, but that's an implicit ordering dependency this
# file previously had no reason to need) -- insert engine2/ ourselves so
# `import grey_to_green` below works regardless of import order.
_ENGINE_DIR = str(Path(__file__).resolve().parents[2] / "engine2")
if _ENGINE_DIR not in sys.path:
    sys.path.insert(0, _ENGINE_DIR)

from grey_to_green import neighborhood_score_from_geojson  # noqa: E402

DATA_DIR = Path(__file__).resolve().parents[2] / "engine2" / "data" / "grey_to_green"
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


def load_green_layers(area: str) -> dict:
    """The canopy/park polygon layer for one pilot area -- see
    engine2.grey_to_green.export_green_layers for what it contains and why
    it's separate from the per-street data in load_area(). 404 if this
    area's pipeline run predates that function (existing pilot areas need
    build_grey_to_green.py re-run to backfill it -- there's no cheap patch
    like update_manifest()'s backfill, since the raw tree/park geometry
    behind this layer isn't saved anywhere else)."""
    safe_name = Path(area).name
    path = DATA_DIR / f"{safe_name}.green.geojson"
    if not path.exists():
        raise HTTPException(status_code=404, detail=f"No canopy/park layer for area {area!r} yet")
    return json.loads(path.read_text(encoding="utf-8"))


def find_covering_area(lon: float, lat: float) -> str | None:
    """Which pilot area's bbox (if any) contains (lon, lat) -- the same bbox
    check documented for the frontend against /api/grey-to-green/areas, done
    here too so /api/grey-to-green/neighborhood works standalone without the
    frontend needing to have already fetched the manifest itself."""
    for entry in list_areas():
        bbox = entry.get("bbox")
        if bbox and bbox[0] <= lon <= bbox[2] and bbox[1] <= lat <= bbox[3]:
            return entry["area"]
    return None


def neighborhood_score(lat: float, lng: float) -> dict | None:
    """Epic 4 DoD item 2 (US1): the Grey-to-Green score for an address's
    immediate neighbourhood -- area-weighted mean green_rate over every
    street within DEFAULT_NEIGHBORHOOD_RADIUS_M, graded the same 1-5 scale
    as a single street.

    None (not a 404) when (lat, lng) isn't covered by any pilot area yet --
    that's the frontend's cue to fall back to the suburb-level canopy figure
    already in each spot's context, not an error state. See the "not every
    point in Greater Melbourne has Grey-to-Green data yet" clarification in
    the Phase 1 progress doc for why that distinction matters.
    """
    area = find_covering_area(lng, lat)
    if area is None:
        return None
    fc = load_area(area)
    result = neighborhood_score_from_geojson((lng, lat), fc)
    if result is None:
        return None
    result["area"] = area
    return result
