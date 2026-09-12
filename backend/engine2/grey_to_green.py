"""
Grey-to-Green scoring for one area: how green is the street corridor along
each road, versus how grey (pavement/building/bare ground).

Shared by build_grey_to_green.py (the CLI that exports per-council GeoJSON)
and reused by phase0_explore.py for the smaller Phase 0 checks. Keeping the
fetch/geometry code in one place so the two don't drift.

Data sources (see /epic4-phase0-findings.md in the project for how these
were validated):
  - Vicmap "Tree Urban Point" WFS -- tree points with canopy_radius_m and
    height_m. CRS: EPSG:7844 (GDA2020).
  - OSM via Overpass -- road centrelines (highway=*), building outlines,
    parks/grass (leisure=park, landuse=grass).

Method (write this in the frontend's legend, not just here -- the whole
point of Epic 4 is not to show a number without saying what it means):
  1. Buffer each road centreline into a corridor. Width depends on the
     road's OSM `highway` classification (see CORRIDOR_HALF_WIDTH_M) --
     NOT a flat 15m for every street. These widths are rough estimates
     (typical AU road-reserve widths / 2), not surveyed values -- refine
     with real reserve-width data if it becomes available.
  2. Union all tree-crown circles (from canopy_radius_m) that fall near
     the corridor -- union, not sum, or overlapping crowns get double
     counted (Phase 0 measured this at +2.2% on real Carlton data).
  3. "Green" = crown union + park/grass polygons, clipped to the corridor.
     "Grey" = whatever corridor area isn't green.
  4. green_rate = green area / corridor area, one number per street. Never
     shown to the user as a number (per the Epic 4 clarification) -- only
     used to grade the street's colour on the map (see grade_from_rate).
"""
import json
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from urllib.parse import urlencode

import requests
from pyproj import Transformer
from shapely.geometry import LineString, Point, Polygon, mapping, shape
from shapely.ops import transform as shapely_transform
from shapely.ops import unary_union
from shapely.strtree import STRtree

VICMAP_WFS = "https://opendata.maps.vic.gov.au/geoserver/wfs"
OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.openstreetmap.ru/api/interpreter",
]
OVERPASS_HEADERS = {"User-Agent": "GrowMelbourne-Phase1/1.0 (FIT5120 student project)"}

# GDA2020 (what Vicmap returns) -> GDA2020 / MGA zone 55, metric, correct
# for Victoria. Do the buffering/area math in this CRS, not in lon/lat degrees.
METRIC_CRS = "EPSG:7855"
GEOGRAPHIC_CRS = "EPSG:7844"

# Rough half-width in metres by OSM `highway` tag -- see module docstring.
# Anything not listed falls back to the "residential" width.
CORRIDOR_HALF_WIDTH_M = {
    "motorway": 20.0,
    "trunk": 18.0,
    "primary": 15.0,
    "primary_link": 15.0,
    "secondary": 12.0,
    "secondary_link": 12.0,
    "tertiary": 10.0,
    "tertiary_link": 10.0,
    "residential": 7.5,
    "living_street": 7.5,
    "unclassified": 7.5,
    "service": 5.0,
    "track": 5.0,
    "footway": 3.0,
    "path": 3.0,
    "cycleway": 3.0,
    "pedestrian": 3.0,
    "steps": 3.0,
}
DEFAULT_HALF_WIDTH_M = CORRIDOR_HALF_WIDTH_M["residential"]

# Road types that aren't really "streets" for this purpose -- skip them.
EXCLUDED_HIGHWAY_TAGS = {"elevator", "corridor", "proposed", "construction"}


TREE_PAGE_SIZE = 5000


def fetch_trees(bbox: tuple[float, float, float, float]) -> dict:
    """GeoJSON FeatureCollection of Vicmap tree points in bbox (minLon, minLat, maxLon, maxLat).

    Pages through the WFS with count/startIndex. Without this, a single
    request silently truncates at the server's default per-request limit
    (GeoServer's is commonly 5000) instead of erroring -- Phase 1 first
    caught this on Essendon, a dense established suburb, whose tree count
    came back as exactly 5000: the suspiciously round number that gave it
    away. A denser area (more street trees per bbox than Carlton/Tarneit)
    could easily exceed that in one page, which would silently undercount
    canopy and bias green_rate low -- worth re-running any earlier export
    through this fixed version to confirm it wasn't already truncated
    (see the Phase 1 progress doc in the project for which ones were re-checked).
    """
    min_lon, min_lat, max_lon, max_lat = bbox
    all_features: list[dict] = []
    start_index = 0

    while True:
        params = {
            "service": "WFS",
            "version": "2.0.0",
            "request": "GetFeature",
            "typeName": "open-data-platform:tree_urban",
            "outputFormat": "application/json",
            "bbox": f"{min_lon},{min_lat},{max_lon},{max_lat},urn:ogc:def:crs:OGC::CRS84",
            "count": TREE_PAGE_SIZE,
            "startIndex": start_index,
        }
        r = requests.get(f"{VICMAP_WFS}?{urlencode(params)}", timeout=60)
        r.raise_for_status()
        page = r.json()
        features = page.get("features", [])
        all_features.extend(features)

        number_matched = page.get("numberMatched")
        # If the server doesn't report numberMatched, we can't tell whether
        # there's more to page through -- stop after one page rather than
        # loop forever, same behaviour as before this fix (not worse, just
        # not better either for a server that omits it).
        if number_matched is None or len(all_features) >= number_matched or not features:
            break
        start_index += len(features)

    return {"type": "FeatureCollection", "features": all_features}


def fetch_osm(bbox: tuple[float, float, float, float]) -> dict:
    """Overpass JSON: roads, buildings, parks/grass in bbox (minLon, minLat, maxLon, maxLat)."""
    min_lon, min_lat, max_lon, max_lat = bbox
    query = f"""
    [out:json][timeout:90];
    (
      way["highway"]({min_lat},{min_lon},{max_lat},{max_lon});
      way["leisure"="park"]({min_lat},{min_lon},{max_lat},{max_lon});
      way["landuse"="grass"]({min_lat},{min_lon},{max_lat},{max_lon});
    );
    out geom;
    """
    last_err = None
    for endpoint in OVERPASS_ENDPOINTS:
        for attempt in range(2):
            try:
                r = requests.post(
                    endpoint, data={"data": query}, headers=OVERPASS_HEADERS, timeout=120
                )
                if r.status_code == 429 and attempt == 0:
                    time.sleep(15)
                    continue
                r.raise_for_status()
                return r.json()
            except Exception as e:  # noqa: BLE001
                last_err = e
                break
    raise last_err


@dataclass
class Street:
    osm_id: int
    name: str | None
    highway: str
    line_metric: object  # shapely LineString, in METRIC_CRS
    corridor: object  # shapely Polygon, in METRIC_CRS


def _way_geometry_metric(way: dict, transformer: Transformer):
    """An Overpass `out geom` way -> shapely geometry in METRIC_CRS.
    Polygon if the way is closed (first point == last point), else LineString."""
    pts = [transformer.transform(p["lon"], p["lat"]) for p in way["geometry"]]
    if len(pts) >= 4 and pts[0] == pts[-1]:
        return Polygon(pts)
    return LineString(pts)


def build_geometries(trees_fc: dict, osm: dict):
    """Reproject raw fetch results into METRIC_CRS shapely geometries.

    Returns (tree_circles: list[Polygon], streets: list[Street], green_areas: list[Polygon])
    """
    to_metric = Transformer.from_crs(GEOGRAPHIC_CRS, METRIC_CRS, always_xy=True)

    tree_circles = []
    for f in trees_fc["features"]:
        radius = f["properties"].get("canopy_radius_m")
        if not radius:
            continue
        lon, lat = shape(f["geometry"]).coords[0]
        x, y = to_metric.transform(lon, lat)
        tree_circles.append(Point(x, y).buffer(radius, quad_segs=16))

    streets: list[Street] = []
    green_areas: list[Polygon] = []
    for el in osm.get("elements", []):
        tags = el.get("tags", {})
        geom = el.get("geometry")
        if not geom:
            continue

        if "highway" in tags:
            highway = tags["highway"]
            if highway in EXCLUDED_HIGHWAY_TAGS:
                continue
            line = _way_geometry_metric(el, to_metric)
            if line.geom_type != "LineString" or line.length == 0:
                continue
            half_width = CORRIDOR_HALF_WIDTH_M.get(highway, DEFAULT_HALF_WIDTH_M)
            corridor = line.buffer(half_width, cap_style="flat")
            streets.append(
                Street(
                    osm_id=el["id"],
                    name=tags.get("name"),
                    highway=highway,
                    line_metric=line,
                    corridor=corridor,
                )
            )
        elif tags.get("leisure") == "park" or tags.get("landuse") == "grass":
            poly = _way_geometry_metric(el, to_metric)
            if poly.geom_type == "Polygon" and poly.is_valid and not poly.is_empty:
                green_areas.append(poly)

    return tree_circles, streets, green_areas


def grade_from_rate(rate: float) -> int:
    """green_rate (0-1) -> a 1-5 grade for map colour, not a shown number.

    Fixed thresholds, not quintiles of this run's data -- so a grade means
    the same thing across different areas/exports, not just "greenest fifth
    of what happened to be in this bbox".
    """
    if rate < 0.05:
        return 1
    if rate < 0.15:
        return 2
    if rate < 0.30:
        return 3
    if rate < 0.50:
        return 4
    return 5


def compute_street_greenery(streets: list[Street], tree_circles: list[Polygon], green_areas: list[Polygon]):
    """One result dict per street: osm_id, name, highway, green_rate, grade,
    corridor_area_m2, green_area_m2, plus the original lon/lat line geometry
    is added by the caller (export_geojson) since this function stays in
    METRIC_CRS throughout.
    """
    canopy_index = STRtree(tree_circles) if tree_circles else None
    park_index = STRtree(green_areas) if green_areas else None

    results = []
    for street in streets:
        corridor = street.corridor
        corridor_area = corridor.area
        if corridor_area == 0:
            continue

        nearby_canopy = []
        if canopy_index is not None:
            for i in canopy_index.query(corridor):
                if tree_circles[i].intersects(corridor):
                    nearby_canopy.append(tree_circles[i])

        nearby_parks = []
        if park_index is not None:
            for i in park_index.query(corridor):
                if green_areas[i].intersects(corridor):
                    nearby_parks.append(green_areas[i])

        green_pieces = nearby_canopy + nearby_parks
        if green_pieces:
            green_union = unary_union(green_pieces)
            green_in_corridor = green_union.intersection(corridor)
            green_area = green_in_corridor.area
        else:
            green_area = 0.0

        rate = green_area / corridor_area
        results.append(
            {
                "osm_id": street.osm_id,
                "name": street.name,
                "highway": street.highway,
                "corridor_area_m2": round(corridor_area, 1),
                "green_area_m2": round(green_area, 1),
                "green_rate": round(rate, 4),
                "grade": grade_from_rate(rate),
                "line_metric": street.line_metric,
            }
        )
    return results


DEFAULT_NEIGHBORHOOD_RADIUS_M = 200.0
"""Team decision (2026-09-12), after Phase 1 testing on Carlton showed 800m
washing out real block-to-block variation in a compact inner-city suburb
(Lygon St vs Canning St went from a clear 13.6% vs 21.7% at 200m to a
barely-different 16.3% vs 17.4% at 800m, because 800m already covered ~48%
of that whole test area). Revisit if a suburb this small turns out to be the
unusual case rather than the common one."""


def neighborhood_green_rate(
    query_lonlat: tuple[float, float],
    street_results: list[dict],
    radius_m: float = DEFAULT_NEIGHBORHOOD_RADIUS_M,
):
    """US1's "neighbourhood score": area-weighted mean green_rate over every
    street within radius_m of an address, then graded the same way a single
    street is (grade_from_rate) so the two mean the same thing on the map.

    query_lonlat: (lon, lat) in WGS84 -- straight from /api/geocode's
    {lat, lng} (note the argument order here is (lon, lat), matching
    GeoJSON convention, not the API's field order).
    street_results: must still have `line_metric` -- i.e. call this before
    export_geojson(), which doesn't need it and doesn't return it.

    Weighted by corridor_area_m2 so a six-lane road within range counts for
    more than a 2m-long footway stub within range; a plain average of
    per-street rates would let a handful of tiny segments swing the result.

    Returns None when no street in street_results is within radius_m -- that
    means the point is outside whatever pilot area street_results covers,
    not that the neighbourhood truly has zero streets. The caller should
    fall back to the existing suburb-level canopy figure in
    engine1/data/context.json for that case. This function doesn't do that
    fallback itself: turning a lat/lng into a suburbKey is already solved on
    the frontend (ReportDraft.suburbKey, sent when a report is submitted),
    so reuse that rather than re-implementing point-in-suburb lookup here.
    """
    to_metric = Transformer.from_crs("EPSG:4326", METRIC_CRS, always_xy=True)
    query_point = Point(*to_metric.transform(*query_lonlat))

    nearby = [r for r in street_results if r["line_metric"].distance(query_point) <= radius_m]
    if not nearby:
        return None

    total_weight = sum(r["corridor_area_m2"] for r in nearby)
    if total_weight == 0:
        return None
    weighted_rate = sum(r["green_rate"] * r["corridor_area_m2"] for r in nearby) / total_weight

    return {
        "green_rate": round(weighted_rate, 4),
        "grade": grade_from_rate(weighted_rate),
        "streets_considered": len(nearby),
        "radius_m": radius_m,
    }


def neighborhood_score_from_geojson(
    query_lonlat: tuple[float, float],
    fc: dict,
    radius_m: float = DEFAULT_NEIGHBORHOOD_RADIUS_M,
):
    """Same aggregation as neighborhood_green_rate(), but starting from an
    already-exported street FeatureCollection (WGS84 LineStrings with
    `corridor_area_m2`/`green_rate` properties, as export_geojson() writes
    and server/grey_to_green.py serves) instead of the in-memory
    street_results dicts that still carry shapely `line_metric` objects.

    This is what the API's /api/grey-to-green/neighborhood endpoint calls:
    by request time the original pipeline run (and its shapely geometries)
    is long gone -- only the persisted GeoJSON exists -- so this reprojects
    each street's coordinates back into METRIC_CRS on the fly. That's a
    cheap coordinate transform over data that's already been computed and
    stored, not a re-fetch of trees/OSM, so it stays fast enough to call
    per request (see the "not real-time" note in the Phase 1 progress doc --
    the expensive pipeline still only ever runs offline).
    """
    to_metric = Transformer.from_crs("EPSG:4326", METRIC_CRS, always_xy=True)

    street_results = []
    for feature in fc.get("features", []):
        coords = feature["geometry"]["coordinates"]
        line_metric = LineString([to_metric.transform(lon, lat) for lon, lat in coords])
        props = feature["properties"]
        street_results.append({
            "line_metric": line_metric,
            "corridor_area_m2": props["corridor_area_m2"],
            "green_rate": props["green_rate"],
        })

    return neighborhood_green_rate(query_lonlat, street_results, radius_m=radius_m)


def export_geojson(street_results: list[dict], out_path):
    """Write street_results as a GeoJSON FeatureCollection of LineStrings in
    WGS84 (lon/lat) -- reprojects back from METRIC_CRS for MapLibre."""
    to_geographic = Transformer.from_crs(METRIC_CRS, "EPSG:4326", always_xy=True)

    features = []
    for r in street_results:
        coords = [to_geographic.transform(x, y) for x, y in r["line_metric"].coords]
        features.append(
            {
                "type": "Feature",
                "geometry": {"type": "LineString", "coordinates": coords},
                "properties": {
                    "osm_id": r["osm_id"],
                    "name": r["name"],
                    "highway": r["highway"],
                    "green_rate": r["green_rate"],
                    "grade": r["grade"],
                    "corridor_area_m2": r["corridor_area_m2"],
                    "green_area_m2": r["green_area_m2"],
                },
            }
        )

    fc = {"type": "FeatureCollection", "features": features}
    if features:
        # The actual extent of the data, not the fetch bbox -- the pipeline
        # can return streets whose corridor pokes slightly outside the bbox
        # it was fetched with, and this is what server/grey_to_green.py's
        # /api/grey-to-green/areas needs to tell the frontend what's covered.
        lons = [pt[0] for feat in features for pt in feat["geometry"]["coordinates"]]
        lats = [pt[1] for feat in features for pt in feat["geometry"]["coordinates"]]
        fc["bbox"] = [min(lons), min(lats), max(lons), max(lats)]

    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(fc, f)
    return fc


def export_green_layers(tree_circles: list[Polygon], green_areas: list[Polygon], out_path):
    """Write the union of tree-crown polygons and the union of park/grass
    polygons as their own small FeatureCollection (WGS84), separate from the
    per-street results in export_geojson() -- so the frontend can show
    canopy and park coverage as their own shapes on the map, not only
    baked into each street's green_rate number. This is what the Epic 4 DoD's
    "park/canopy 可对比" line needs: something to actually compare against,
    not just a derived per-street colour grade.

    Unioned into one polygon per layer, not one feature per tree/park -- a
    few thousand individual tree circles (Carlton alone has 4359) would make
    this file far bigger than the street GeoJSON for no visual benefit at
    normal map zoom levels. Lightly simplified (0.5m tolerance, invisible at
    map scale) to keep the union's boundary from ballooning with every
    tree-circle's arc segments.

    Skips a layer entirely if there's nothing to show (e.g. a bbox with no
    parks) rather than writing an empty geometry.

    Existing pilot areas built before this function existed don't have a
    layer yet -- their raw tree/park geometry wasn't persisted anywhere, so
    backfilling means re-running build_grey_to_green.py for them, not a
    cheap offline patch like update_manifest()'s backfill.
    """
    to_geographic = Transformer.from_crs(METRIC_CRS, "EPSG:4326", always_xy=True)

    def reproject(geom):
        return shapely_transform(to_geographic.transform, geom.simplify(0.5, preserve_topology=True))

    features = []
    if tree_circles:
        canopy_union = unary_union(tree_circles)
        features.append({
            "type": "Feature",
            "geometry": mapping(reproject(canopy_union)),
            "properties": {"layer": "canopy", "area_m2": round(canopy_union.area, 1)},
        })
    if green_areas:
        park_union = unary_union(green_areas)
        features.append({
            "type": "Feature",
            "geometry": mapping(reproject(park_union)),
            "properties": {"layer": "park", "area_m2": round(park_union.area, 1)},
        })

    fc = {"type": "FeatureCollection", "features": features}
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(fc, f)
    return fc


def update_manifest(out_dir, area: str, fc: dict) -> list[dict]:
    """Add/replace `area`'s entry in manifest.json -- the small index
    server/grey_to_green.py's `/api/grey-to-green/areas` reads so the
    frontend can tell which pilot areas have street-level data ready (and
    their bbox) without downloading every GeoJSON file.

    Takes the FeatureCollection export_geojson() already built (not raw
    street_results), so this also works as a one-off backfill for GeoJSON
    files exported before this function existed -- see
    engine2/backfill_manifest.py.
    """
    from pathlib import Path

    out_dir = Path(out_dir)
    manifest_path = out_dir / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else []
    manifest = [entry for entry in manifest if entry["area"] != area]

    rates = [f["properties"]["green_rate"] for f in fc["features"]]
    manifest.append(
        {
            "area": area,
            "bbox": fc.get("bbox"),
            "streetCount": len(fc["features"]),
            "meanGreenRate": round(sum(rates) / len(rates), 4) if rates else None,
            "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        }
    )
    manifest.sort(key=lambda entry: entry["area"])
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest
