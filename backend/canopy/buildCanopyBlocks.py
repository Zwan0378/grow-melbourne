"""Builds frontend/public/canopy/canopyBlocks.geojson: one polygon per ABS mesh block
across Greater Melbourne with its tree canopy percentage, for the Grey-to-Green heat map.

Sources, joined on the 2016 mesh block code:
1. Geometry, code and land-use category: ABS ASGS 2016 Mesh Blocks, MB_GEN layer,
   fetched from the ABS ArcGIS REST API (no download needed).
   https://geo.abs.gov.au/arcgis/rest/services/ASGS2016/MB/FeatureServer/1
2. Canopy percentage: Victorian DTP "Metropolitan Melbourne Urban Heat Islands and Urban
   Vegetation 2018", resource HEATURBANHEAT2018, field PerAnyTree (trees over 3 m).
   Download once by hand: open
   https://discover.data.vic.gov.au/dataset/metropolitan-melbourne-urban-heat-islands-and-urban-vegetation-2018
   follow the DataShare link, pick HEATURBANHEAT2018 as Shapefile, unzip it, and pass the
   folder as --heat-shp. Only its attribute table (.dbf) is read.
Both are CC BY 4.0.

Run:
  pip install requests shapely pyproj pyshp
  python buildCanopyBlocks.py --heat-shp /path/to/HEATURBANHEAT2018 --out-dir /path/to/frontend/public/canopy

Add --bbox lon_min,lat_min,lon_max,lat_max for a quick test over a small area; that writes
canopyBlocks.test.geojson and leaves the real file alone.
"""
import argparse
import json
import time
from pathlib import Path

import requests
import shapefile  # pyshp
from pyproj import Transformer
from shapely.geometry import shape, mapping
from shapely.ops import transform as shapely_transform

# Layer 1 is the generalised polygon layer; layer 2 is centroids only.
ABS_MB_QUERY = "https://geo.abs.gov.au/arcgis/rest/services/ASGS2016/MB/FeatureServer/1/query"
# lon_min, lat_min, lon_max, lat_max; the same box the frontend map is limited to.
GREATER_MELBOURNE_BBOX = (144.15, -38.6, 145.65, -37.45)

METRIC_CRS = "EPSG:7855"  # GDA2020 / MGA zone 55
SIMPLIFY_TOLERANCE_M = 8.0  # metres; keeps the file small without visible loss
COORD_DECIMALS = 5  # about 1 m
PAGE_SIZE = 2000  # the server's maximum per query


def fetch_abs_mesh_blocks(bbox: tuple[float, float, float, float]) -> list[dict]:
    """Mesh blocks intersecting bbox as EPSG:4326 GeoJSON features, fetched page by page."""
    lon_min, lat_min, lon_max, lat_max = bbox
    features: list[dict] = []
    offset = 0
    while True:
        params = {
            "where": "STATE_CODE_2016='2'",  # 2 = Victoria
            "geometry": f"{lon_min},{lat_min},{lon_max},{lat_max}",
            "geometryType": "esriGeometryEnvelope",
            "inSR": 4326,
            "spatialRel": "esriSpatialRelIntersects",
            "outFields": "MB_CODE_2016,MB_CATEGORY_NAME_2016",
            "returnGeometry": "true",
            "outSR": 4326,
            "f": "geojson",
            "resultOffset": offset,
            "resultRecordCount": PAGE_SIZE,
        }
        resp = requests.get(ABS_MB_QUERY, params=params, timeout=120)
        resp.raise_for_status()
        fc = resp.json()
        if "error" in fc:
            raise SystemExit(f"ABS FeatureServer error: {fc['error']}")
        feats = fc.get("features", [])
        features.extend(feats)
        print(f"  fetched {len(features)} mesh blocks so far...")
        if len(feats) < PAGE_SIZE:
            break
        offset += len(feats)
        time.sleep(0.2)
    return features


def load_canopy_by_mb(heat_shp_dir: Path) -> dict[str, float]:
    """Mesh block code to canopy percentage, read from the shapefile's attribute table."""
    shp_files = sorted(Path(heat_shp_dir).glob("*.shp"))
    if not shp_files:
        raise SystemExit(f"No .shp file under {heat_shp_dir}. Unzip the HEATURBANHEAT2018 download there first.")
    sf = shapefile.Reader(str(shp_files[0]))
    fields = [f[0] for f in sf.fields[1:]]  # the first entry is the deletion flag

    def find_field(*candidates: str) -> str:
        for candidate in candidates:
            for f in fields:
                if f.lower() == candidate.lower():
                    return f
        raise SystemExit(f"None of {candidates} found in {shp_files[0].name}. Its fields are: {fields}")

    mb_field = find_field("MB_CODE16", "MB_CODE_2016")
    canopy_field = find_field("PerAnyTree", "PerAnyTre")  # dbf field names stop at 10 characters

    out: dict[str, float] = {}
    for record in sf.iterRecords():
        row = dict(zip(fields, record))
        mb = str(row[mb_field]).strip()
        canopy = row[canopy_field]
        if mb and canopy not in (None, ""):
            out[mb] = float(canopy)
    print(f"  {len(out)} mesh blocks with a canopy figure in {shp_files[0].name}")
    return out


def _round_geojson_coords(geometry: dict, ndigits: int) -> dict:
    def round_ring(coords):
        return [[round(c, ndigits) for c in pt] for pt in coords]

    if geometry["type"] == "Polygon":
        geometry["coordinates"] = [round_ring(ring) for ring in geometry["coordinates"]]
    elif geometry["type"] == "MultiPolygon":
        geometry["coordinates"] = [
            [round_ring(ring) for ring in poly] for poly in geometry["coordinates"]
        ]
    return geometry


def build_features(abs_features: list[dict], canopy_by_mb: dict[str, float]) -> list[dict]:
    to_metric = Transformer.from_crs("EPSG:4326", METRIC_CRS, always_xy=True)
    to_geographic = Transformer.from_crs(METRIC_CRS, "EPSG:4326", always_xy=True)

    out: list[dict] = []
    dropped_no_canopy = 0
    dropped_empty_geom = 0
    for feat in abs_features:
        props = feat["properties"]
        mb = str(props["MB_CODE_2016"])
        canopy = canopy_by_mb.get(mb)
        if canopy is None:
            dropped_no_canopy += 1
            continue  # no measured figure: left out, not counted as 0

        geom = shape(feat["geometry"])
        geom_metric = shapely_transform(to_metric.transform, geom)
        simplified = geom_metric.simplify(SIMPLIFY_TOLERANCE_M, preserve_topology=True)
        if simplified.is_empty:
            dropped_empty_geom += 1
            continue
        geom_out = shapely_transform(to_geographic.transform, simplified)
        geometry = _round_geojson_coords(mapping(geom_out), COORD_DECIMALS)

        out.append(
            {
                "type": "Feature",
                "geometry": geometry,
                "properties": {
                    "mb": mb,
                    "canopy": round(float(canopy), 1),
                    "cat": props.get("MB_CATEGORY_NAME_2016") or "Other",
                },
            }
        )
    print(
        f"  {len(out)} mesh blocks kept, {dropped_no_canopy} dropped (no canopy "
        f"figure), {dropped_empty_geom} dropped (simplified to nothing)"
    )
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--heat-shp",
        required=True,
        type=Path,
        help="Folder containing the unzipped HEATURBANHEAT2018 shapefile",
    )
    parser.add_argument(
        "--out-dir",
        required=True,
        type=Path,
        help="The frontend/public/canopy folder",
    )
    parser.add_argument(
        "--bbox",
        default=None,
        help="Test run over a small area, lon_min,lat_min,lon_max,lat_max; writes canopyBlocks.test.geojson",
    )
    args = parser.parse_args()

    if args.bbox:
        bbox = tuple(float(x) for x in args.bbox.split(","))
        if len(bbox) != 4:
            raise SystemExit("--bbox needs four comma-separated numbers: lon_min,lat_min,lon_max,lat_max")
        out_filename = "canopyBlocks.test.geojson"
        print(f"Test run over {bbox}, writing {out_filename}")
    else:
        bbox = GREATER_MELBOURNE_BBOX
        out_filename = "canopyBlocks.geojson"

    print("Fetching ABS mesh block boundaries...")
    abs_features = fetch_abs_mesh_blocks(bbox)

    print("Reading canopy percentages from the DTP shapefile...")
    canopy_by_mb = load_canopy_by_mb(args.heat_shp)

    print("Joining and simplifying...")
    features = build_features(abs_features, canopy_by_mb)

    fc = {"type": "FeatureCollection", "features": features}

    args.out_dir.mkdir(parents=True, exist_ok=True)
    out_path = args.out_dir / out_filename
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(fc, f, separators=(",", ":"))
    size_mb = out_path.stat().st_size / (1024 * 1024)
    print(f"wrote {out_path} ({size_mb:.1f} MB)")

    if size_mb > 20:
        print(f"{size_mb:.1f} MB is more than the browser should fetch; raise SIMPLIFY_TOLERANCE_M.")


if __name__ == "__main__":
    main()
