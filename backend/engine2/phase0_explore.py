"""
Phase 0 data survey for Epic 4 (Grey-to-Green).

Run this on a machine with normal internet access (the cloud sandbox used to
draft this script has restricted egress -- Vicmap WFS worked from there,
Overpass and PyPI did not, so the union-area check below needs shapely,
which could only be pip-installed on a normal machine):

    pip install requests shapely pyproj
    python phase0_explore.py

What it does, for one small test bbox (default: Carlton, VIC):
  1. Queries the Vicmap "Tree Urban Point" WFS layer, saves raw GeoJSON,
     and reports field completeness + declared CRS.
  2. Queries Overpass for roads / buildings / parks in the same bbox,
     saves raw GeoJSON, and reports counts by type.
  3. If shapely is installed: reprojects tree points to a local metric CRS,
     builds crown circles from canopy_radius_m, and compares the naive sum
     of circle areas to the true union area -- the "do overlapping crowns
     get double-counted" question from the Epic 4 feasibility review.

Findings from an 8-tree sample pulled manually during Phase 0 research
(2026-09-11, via the Vicmap WFS DescribeFeatureType + GetFeature):
  - Fields confirmed present on open-data-platform:tree_urban:
    canopy_radius_m, height_m, dense_canopy, feature_type, feature_subtype,
    source/height metadata dates.
  - CRS confirmed: EPSG:7844 (GDA2020, geographic lat/lon) -- close enough
    to WGS84 (~1.8m) to not matter at this scale, but reproject properly
    for anything that compares against OSM/MapLibre coordinates.
  - In that 8-tree sample, 0 of the 28 possible pairs overlapped (nearest
    pair was ~8.5m apart against a combined radius of ~6.6m). That's too
    small a sample to conclude overlap is a non-issue generally -- denser
    plantings or bushland areas likely behave differently. Still union
    (not sum) the crown polygons in the real pipeline; it's the correct
    default and the 8-tree result doesn't fully clear it. This script's
    job is to re-run that check on a much bigger, real sample.
"""
import json
import sys
import time
from pathlib import Path
from urllib.parse import urlencode

import requests

# --- test area: Carlton, VIC (already has seed report data in the repo) ---
BBOX_WGS84 = (144.960, -37.808, 144.975, -37.795)  # minLon, minLat, maxLon, maxLat

OUT_DIR = Path(__file__).parent / "phase0_data"
OUT_DIR.mkdir(exist_ok=True)

VICMAP_WFS = "https://opendata.maps.vic.gov.au/geoserver/wfs"
OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.openstreetmap.ru/api/interpreter",
]
# Some Overpass instances reject the default python-requests User-Agent
# (406/403) or want a way to identify the app per the Nominatim/Overpass
# usage policy -- send a real one, no personal info.
OVERPASS_HEADERS = {"User-Agent": "GrowMelbourne-Phase0/1.0 (FIT5120 student project)"}


def fetch_trees(bbox):
    min_lon, min_lat, max_lon, max_lat = bbox
    params = {
        "service": "WFS",
        "version": "2.0.0",
        "request": "GetFeature",
        "typeName": "open-data-platform:tree_urban",
        "outputFormat": "application/json",
        "bbox": f"{min_lon},{min_lat},{max_lon},{max_lat},urn:ogc:def:crs:OGC::CRS84",
    }
    url = f"{VICMAP_WFS}?{urlencode(params)}"
    print(f"GET {url}")
    r = requests.get(url, timeout=60)
    r.raise_for_status()
    return r.json()


def fetch_osm(bbox):
    min_lon, min_lat, max_lon, max_lat = bbox
    query = f"""
    [out:json][timeout:60];
    (
      way["highway"]({min_lat},{min_lon},{max_lat},{max_lon});
      way["building"]({min_lat},{min_lon},{max_lat},{max_lon});
      way["leisure"="park"]({min_lat},{min_lon},{max_lat},{max_lon});
      way["landuse"="grass"]({min_lat},{min_lon},{max_lat},{max_lon});
    );
    out geom;
    """
    last_err = None
    for endpoint in OVERPASS_ENDPOINTS:
        for attempt in range(2):
            try:
                print(f"POST {endpoint} (attempt {attempt + 1})")
                r = requests.post(
                    endpoint, data={"data": query}, headers=OVERPASS_HEADERS, timeout=90
                )
                if r.status_code == 429 and attempt == 0:
                    print("  429 rate limited, waiting 15s and retrying same endpoint")
                    time.sleep(15)
                    continue
                r.raise_for_status()
                return r.json()
            except Exception as e:  # noqa: BLE001
                last_err = e
                print(f"  failed ({e})")
                break
        print("  moving to next endpoint")
    raise last_err


def report_tree_fields(fc):
    features = fc["features"]
    n = len(features)
    print(f"\n=== Vicmap trees: {n} features in bbox ===")
    if n == 0:
        print("No trees returned -- widen the bbox.")
        return
    for field in ["canopy_radius_m", "height_m", "dense_canopy"]:
        non_null = sum(1 for f in features if f["properties"].get(field) is not None)
        print(f"  {field}: {non_null}/{n} non-null ({non_null / n:.0%})")
    crs = fc.get("crs", {}).get("properties", {}).get("name", "not declared in response")
    print(f"  declared CRS: {crs}")
    Path(OUT_DIR / "trees.geojson").write_text(json.dumps(fc))
    print(f"  saved -> {OUT_DIR / 'trees.geojson'}")


def report_osm(osm):
    elements = osm.get("elements", [])
    print(f"\n=== OSM: {len(elements)} elements in bbox ===")
    by_highway = {}
    building_count = 0
    park_count = 0
    for el in elements:
        tags = el.get("tags", {})
        if "highway" in tags:
            by_highway[tags["highway"]] = by_highway.get(tags["highway"], 0) + 1
        if "building" in tags:
            building_count += 1
        if tags.get("leisure") == "park" or tags.get("landuse") == "grass":
            park_count += 1
    print(f"  roads by highway= tag: {by_highway}")
    print(f"  buildings: {building_count}")
    print(f"  parks/grass: {park_count}")
    Path(OUT_DIR / "osm.json").write_text(json.dumps(osm))
    print(f"  saved -> {OUT_DIR / 'osm.json'}")


def check_canopy_overlap(fc):
    try:
        from pyproj import Transformer
        from shapely.geometry import shape
        from shapely.ops import unary_union
    except ImportError:
        print(
            "\n=== Canopy overlap check SKIPPED "
            "(pip install shapely pyproj to enable) ==="
        )
        return

    # GDA2020 / MGA zone 55 -- correct metric CRS for this part of Victoria.
    to_metric = Transformer.from_crs("EPSG:7844", "EPSG:7855", always_xy=True)

    circles = []
    radii = []
    for f in fc["features"]:
        r = f["properties"].get("canopy_radius_m")
        if r is None:
            continue
        lon, lat = shape(f["geometry"]).coords[0]
        x, y = to_metric.transform(lon, lat)
        circles.append((x, y))
        radii.append(r)

    from shapely.geometry import Point

    polys = [Point(x, y).buffer(r, quad_segs=32) for (x, y), r in zip(circles, radii)]
    naive_sum = sum(p.area for p in polys)
    union_area = unary_union(polys).area
    n = len(polys)
    pct = (naive_sum / union_area - 1) * 100 if union_area else 0

    print(f"\n=== Canopy overlap check ({n} trees with a radius) ===")
    print(f"  naive sum of crown areas: {naive_sum:,.0f} m^2")
    print(f"  true union area:          {union_area:,.0f} m^2")
    print(f"  naive sum overestimates union by: {pct:.1f}%")
    if pct > 2:
        print("  -> non-trivial overlap: union the polygons, don't sum radii.")
    else:
        print("  -> overlap negligible in this sample; still union to be safe.")


def main():
    bbox = BBOX_WGS84
    if len(sys.argv) == 5:
        bbox = tuple(float(x) for x in sys.argv[1:5])
    print(f"bbox (minLon, minLat, maxLon, maxLat): {bbox}")

    trees = fetch_trees(bbox)
    report_tree_fields(trees)
    check_canopy_overlap(trees)

    try:
        osm = fetch_osm(bbox)
        report_osm(osm)
    except Exception as e:  # noqa: BLE001
        print(f"\n=== OSM fetch failed: {e} ===")
        print("Both public Overpass endpoints were tried. If this keeps failing,")
        print("try https://overpass.openstreetmap.ru/api/interpreter, or download")
        print("a Geofabrik extract for Victoria and clip it locally instead.")


if __name__ == "__main__":
    main()
