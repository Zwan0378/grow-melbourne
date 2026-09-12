"""
Phase 2 breadth smoke test: run the Grey-to-Green pipeline against one small
sample area in each of the 31 Greater Melbourne councils, to check the
pipeline holds up across very different kinds of places before committing to
full-council-boundary production data -- that's a much bigger, separate
decision (data volume, storage/deploy strategy, Overpass query limits for
huge areas) that needs the team, not something this script attempts.

Sample points are NOT hand-guessed. They're computed from the same data
Epic 5 already downloaded and committed:

  * frontend/src/data/lgaPolygons.json -- each council's actual boundary
    polygon (Vicmap Admin, via backend/engine1/build_council_areas.py). For
    each council this script picks a "representative point": a point
    algorithmically guaranteed to fall strictly inside that council's real
    boundary (see representative_point() below), so the sample bbox can
    never accidentally land outside the council or in a neighbouring one.
  * frontend/src/data/councils.ts -- each council's official name and its
    existing Northern/Eastern/Southern/Western/Inner/Inner South East
    region grouping (COUNCIL_ROWS), used here instead of an invented
    inner/middle/growth/coastal/hills split.
  * frontend/src/data/councilAreas.ts -- locality -> council attribution,
    used only to attach a readable example locality name to each council
    for log output. It is NOT used to place the sample point (this file
    has no locality geometry, only the locality/council text mapping), so
    the named locality is illustrative only and may not be the closest
    place to the actual sampled coordinates.

This does NOT touch engine2/data/grey_to_green/ or its manifest.json -- those
are the production pilot areas server/grey_to_green.py actually serves.
Output goes to engine2/data/phase2_samples/ with its own summary.json, kept
deliberately separate so a smoke-test run can never accidentally get served
to the frontend as if it were validated pilot data.

Each sample area is a small ~1.3km bbox (same size as the Carlton/Tarneit/
Essendon Phase 1 test areas) centred on the council's representative point,
NOT the council's full administrative boundary.

    python engine2/phase2_sample_test.py
    python engine2/phase2_sample_test.py --only wyndham hume casey   # a subset
    python engine2/phase2_sample_test.py --skip-known                # skip councils already validated in Phase 1

Takes roughly 31 * (fetch time + 1.5s politeness delay) -- expect several
minutes total, longer if Overpass rate-limits and this has to retry.
"""
import argparse
import json
import re
import sys
import time
import traceback
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from grey_to_green import (  # noqa: E402
    build_geometries,
    compute_street_greenery,
    export_geojson,
    fetch_osm,
    fetch_trees,
)

OUT_DIR = Path(__file__).parent / "data" / "phase2_samples"
SUMMARY_PATH = OUT_DIR / "summary.json"

HALF_LON = 0.0075
HALF_LAT = 0.0065

# repo root is two levels up from backend/engine2/
FRONTEND_DATA_DIR = Path(__file__).resolve().parents[2] / "frontend" / "src" / "data"
LGA_POLYGONS_JSON = FRONTEND_DATA_DIR / "lgaPolygons.json"
COUNCILS_TS = FRONTEND_DATA_DIR / "councils.ts"
COUNCIL_AREAS_TS = FRONTEND_DATA_DIR / "councilAreas.ts"

# Presentation order only (inner-to-outer-ish) -- not itself sourced data,
# just how the region groups from councils.ts get printed/summarised.
REGION_ORDER = ["Inner", "Inner South East", "Northern", "Eastern", "Southern", "Western"]

# Councils containing the exact suburbs Phase 1 already validated (Carlton,
# Essendon, Tarneit). --skip-known skips the whole council, not necessarily
# the literal same coordinates: this run's representative point for e.g.
# 'melbourne' is computed from the council polygon and may land somewhere
# other than Carlton specifically. The point is that the pipeline is already
# known to work somewhere in these three councils, so re-testing them is low
# value, not that the exact bbox is identical to Phase 1's.
KNOWN_GOOD = {"melbourne", "moonee-valley", "wyndham"}


# --------------------------------------------------------------------------
# Pure-Python polygon geometry -- no shapely dependency needed for this
# script. (The real grey_to_green pipeline still uses shapely downstream;
# this is only for picking a guaranteed-inside sample point from the already
# -built council polygons.)
# --------------------------------------------------------------------------

def _ring_crossings(ring, y):
    """x-coordinates where a horizontal line at height y crosses this ring's
    edges, using the standard half-open rule so a crossing exactly at a
    vertex is only ever counted once."""
    xs = []
    n = len(ring)
    for i in range(n):
        x1, y1 = ring[i]
        x2, y2 = ring[(i + 1) % n]
        if y1 == y2:
            continue
        if (y1 <= y < y2) or (y2 <= y < y1):
            t = (y - y1) / (y2 - y1)
            xs.append(x1 + t * (x2 - x1))
    return sorted(xs)


def _intervals_from_crossings(xs):
    return [(xs[i], xs[i + 1]) for i in range(0, len(xs) - 1, 2)]


def _subtract_intervals(base, holes):
    result = list(base)
    for hole_lo, hole_hi in holes:
        next_result = []
        for lo, hi in result:
            if hole_hi <= lo or hole_lo >= hi:
                next_result.append((lo, hi))
                continue
            if hole_lo > lo:
                next_result.append((lo, hole_lo))
            if hole_hi < hi:
                next_result.append((hole_hi, hi))
        result = next_result
    return result


def representative_point(rings):
    """A point guaranteed to lie strictly inside the polygon described by
    `rings` (rings[0] = exterior, rings[1:] = holes, each a list of
    [lon, lat] pairs -- GeoJSON Polygon coordinates). Tries several
    horizontal scanlines and keeps the widest inside-the-polygon chord
    found, taking its midpoint -- the same idea as shapely's
    representative_point(), reimplemented here so this script has no new
    dependency."""
    exterior = rings[0]
    holes = rings[1:]
    ys = [p[1] for p in exterior]
    lo_y, hi_y = min(ys), max(ys)
    mean_y = sum(ys) / len(ys)
    candidate_ys = [mean_y] + [lo_y + f * (hi_y - lo_y) for f in (0.25, 0.75, 0.4, 0.6, 0.15, 0.85)]

    best = None  # (width, x_mid, y)
    for y in candidate_ys:
        ext_intervals = _intervals_from_crossings(_ring_crossings(exterior, y))
        if not ext_intervals:
            continue
        hole_intervals = []
        for hole in holes:
            hole_intervals.extend(_intervals_from_crossings(_ring_crossings(hole, y)))
        usable = _subtract_intervals(ext_intervals, hole_intervals)
        for lo, hi in usable:
            width = hi - lo
            if best is None or width > best[0]:
                best = (width, (lo + hi) / 2, y)

    if best is None:
        raise ValueError("could not find a scanline through this polygon -- unexpected geometry")
    return best[1], best[2]  # lon, lat


def _point_in_ring(x, y, ring):
    inside = False
    n = len(ring)
    for i in range(n):
        x1, y1 = ring[i]
        x2, y2 = ring[(i + 1) % n]
        if (y1 > y) != (y2 > y):
            x_int = x1 + (y - y1) / (y2 - y1) * (x2 - x1)
            if x < x_int:
                inside = not inside
    return inside


def point_in_polygon(x, y, rings):
    if not _point_in_ring(x, y, rings[0]):
        return False
    return not any(_point_in_ring(x, y, hole) for hole in rings[1:])


# --------------------------------------------------------------------------
# Loading the three real data files
# --------------------------------------------------------------------------

def council_slug(name):
    """Same slugging rule build_council_areas.py uses, so ids line up with
    lgaPolygons.json exactly."""
    return re.sub(r"[^a-z]+", "-", name.lower()).strip("-")


def load_council_polygons(path):
    if not path.exists():
        raise FileNotFoundError(f"expected council boundary data at {path} -- is this repo checkout complete?")
    data = json.loads(path.read_text(encoding="utf-8"))
    polygons = {}
    for feature in data["features"]:
        cid = feature["properties"]["id"]
        geom = feature["geometry"]
        if geom["type"] != "Polygon":
            raise ValueError(
                f"council {cid!r} has geometry type {geom['type']!r}, expected Polygon -- "
                "representative_point() only handles single polygons, not MultiPolygon"
            )
        polygons[cid] = geom["coordinates"]
    return polygons


def load_council_regions(path):
    if not path.exists():
        raise FileNotFoundError(f"expected council metadata at {path} -- is this repo checkout complete?")
    text = path.read_text(encoding="utf-8")
    match = re.search(r"const COUNCIL_ROWS.*?=\s*\[(.*?)\n\]", text, re.S)
    if not match:
        raise ValueError(f"couldn't find COUNCIL_ROWS array in {path} -- has the file's format changed?")
    rows = re.findall(r"\['([^']+)',\s*'([^']+)',", match.group(1))
    if not rows:
        raise ValueError(f"COUNCIL_ROWS in {path} matched but no rows were parsed -- has the format changed?")
    return {council_slug(name): {"name": name, "region": region} for name, region in rows}


def load_example_localities(path):
    """council slug -> sorted example locality names for which that council
    is the *dominant* (largest-share) entry in councilAreas.ts. Text-only;
    there's no locality geometry in this file, so these are just readable
    labels, not the nearest place to any specific coordinate."""
    if not path.exists():
        raise FileNotFoundError(f"expected locality data at {path} -- is this repo checkout complete?")
    localities = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line.startswith("["):
            continue
        tokens = re.findall(r"'([^']*)'", line)
        if len(tokens) < 2:
            continue
        locality, dominant_council, *_rest = tokens
        localities.setdefault(dominant_council, []).append(locality)
    for slug in localities:
        localities[slug].sort()
    return localities


def build_sample_points():
    """One representative-point sample row per council, derived entirely
    from the three files above -- no hand-picked coordinates."""
    polygons = load_council_polygons(LGA_POLYGONS_JSON)
    regions = load_council_regions(COUNCILS_TS)
    localities = load_example_localities(COUNCIL_AREAS_TS)

    only_in_polygons = set(polygons) - set(regions)
    only_in_regions = set(regions) - set(polygons)
    if only_in_polygons or only_in_regions:
        raise ValueError(
            "council id mismatch between lgaPolygons.json and councils.ts -- "
            f"in lgaPolygons.json but not councils.ts: {sorted(only_in_polygons)}; "
            f"in councils.ts but not lgaPolygons.json: {sorted(only_in_regions)}"
        )

    points = []
    for slug, rings in polygons.items():
        lon, lat = representative_point(rings)
        if not point_in_polygon(lon, lat, rings):
            # Should be unreachable given representative_point()'s own logic,
            # but this is cheap to check and a silent miss here would mean a
            # sample bbox for a real council could land outside it.
            raise ValueError(f"representative point for {slug!r} failed its own in-polygon check")
        info = regions[slug]
        example = localities.get(slug)
        points.append({
            "area_key": slug,
            "council": info["name"],
            "region": info["region"],
            "example_locality": example[0] if example else None,
            "lon": lon,
            "lat": lat,
        })

    points.sort(key=lambda p: (REGION_ORDER.index(p["region"]), p["council"]))
    return points


# --------------------------------------------------------------------------
# Running the pipeline against each sample point
# --------------------------------------------------------------------------

def run_one(point):
    lon, lat = point["lon"], point["lat"]
    bbox = (lon - HALF_LON, lat - HALF_LAT, lon + HALF_LON, lat + HALF_LAT)
    trees_fc = fetch_trees(bbox)
    osm = fetch_osm(bbox)
    tree_circles, streets, green_areas = build_geometries(trees_fc, osm)
    results = compute_street_greenery(streets, tree_circles, green_areas)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    export_geojson(results, OUT_DIR / f"{point['area_key']}.geojson")

    rates = [r["green_rate"] for r in results]
    mean_rate = round(sum(rates) / len(rates), 4) if rates else None
    return {
        "area": point["area_key"],
        "council": point["council"],
        "region": point["region"],
        "example_locality": point["example_locality"],
        "bbox": list(bbox),
        "status": "ok",
        "treeCount": len(trees_fc.get("features", [])),
        "streetCount": len(results),
        "meanGreenRate": mean_rate,
    }


def describe(row: dict) -> str:
    if row["status"] != "ok":
        return f"FAILED: {row.get('error')}"
    rate = row["meanGreenRate"]
    rate_txt = f"{rate:.2%}" if rate is not None else "n/a (no streets scored)"
    return f"ok: {row['treeCount']} trees, {row['streetCount']} streets, mean green_rate {rate_txt}"


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--only", nargs="+", metavar="AREA_KEY", help="only run these council ids (e.g. wyndham hume casey)")
    parser.add_argument("--skip-known", action="store_true",
                         help="skip councils already validated in Phase 1 (melbourne, moonee-valley, wyndham)")
    parser.add_argument("--delay", type=float, default=1.5,
                         help="seconds to pause between areas -- politeness to Overpass/Vicmap (default 1.5)")
    args = parser.parse_args()

    points = build_sample_points()
    assert len(points) == 31, f"expected 31 councils, got {len(points)}"

    if args.only:
        wanted = set(args.only)
        points = [p for p in points if p["area_key"] in wanted]
        missing = wanted - {p["area_key"] for p in points}
        if missing:
            print(f"warning: unknown area key(s), skipped: {sorted(missing)}")
    if args.skip_known:
        points = [p for p in points if p["area_key"] not in KNOWN_GOOD]

    print(f"running {len(points)} sample area(s)...\n")

    summary = []
    try:
        for i, point in enumerate(points):
            locality_txt = point["example_locality"] or "n/a"
            print(f"[{i + 1}/{len(points)}] {point['council']} ({point['region']}) -- "
                  f"near {locality_txt} ({point['area_key']})...", end=" ", flush=True)
            try:
                row = run_one(point)
            except Exception as e:  # noqa: BLE001
                lon, lat = point["lon"], point["lat"]
                row = {
                    "area": point["area_key"], "council": point["council"], "region": point["region"],
                    "example_locality": point["example_locality"],
                    "bbox": [lon - HALF_LON, lat - HALF_LAT, lon + HALF_LON, lat + HALF_LAT],
                    "status": "failed", "error": f"{type(e).__name__}: {e}",
                }
                traceback.print_exc()
            print(describe(row))
            summary.append(row)
            if i < len(points) - 1:
                time.sleep(args.delay)
    except KeyboardInterrupt:
        print("\ninterrupted -- writing partial summary for what finished so far")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    SUMMARY_PATH.write_text(json.dumps(summary, indent=2), encoding="utf-8")

    ok = [r for r in summary if r["status"] == "ok"]
    failed = [r for r in summary if r["status"] != "ok"]

    print(f"\n{'=' * 70}")
    print(f"{len(ok)}/{len(summary)} succeeded, {len(failed)} failed")

    if failed:
        print("\nfailed areas:")
        for r in failed:
            print(f"  {r['area']} ({r['council']}): {r.get('error')}")

    print("\nby region:")
    for region in REGION_ORDER:
        region_rows = [r for r in ok if r["region"] == region]
        if not region_rows:
            continue
        rates = [r["meanGreenRate"] for r in region_rows if r["meanGreenRate"] is not None]
        avg_txt = f"{sum(rates) / len(rates):.2%}" if rates else "n/a"
        print(f"  {region:18s}: {len(region_rows)} areas, avg mean green_rate {avg_txt}")

    print(f"\nfull summary -> {SUMMARY_PATH}")
    print(f"per-area GeoJSON -> {OUT_DIR}/<area>.geojson")


if __name__ == "__main__":
    main()
