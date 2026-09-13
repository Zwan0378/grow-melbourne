"""Builds frontend/public/canopy/melbourne-canopy.geojson: a mesh-block-level
tree canopy layer covering all of Greater Melbourne, for Epic 4's city-wide
Grey-to-Green heatmap.

Two official sources, joined by 2016 ABS mesh block code. Neither is engine2's
Vicmap tree-point/OSM pipeline -- this is a separate, coarser, city-wide layer;
engine2's per-street corridor data for the three pilot areas is untouched.

1. GEOMETRY + mesh block code + land-use category
   ABS ASGS 2016 Mesh Blocks, "MB_GEN" (generalised -- i.e. already
   simplified for exactly this kind of thin-client web map) layer, fetched
   live via the ABS ArcGIS REST API. No manual download: this script pages
   through it, filtered server-side to Victoria and to the Greater
   Melbourne bbox below, and asks the server to hand back EPSG:4326
   GeoJSON directly (outSR=4326) so there's no reprojection to do for this
   half of the join.
   https://geo.abs.gov.au/arcgis/rest/services/ASGS2016/MB/FeatureServer/1
   Fields used: MB_CODE_2016, MB_CATEGORY_NAME_2016 (the ABS's own
   standard mesh block land-use classification -- Residential, Commercial,
   Industrial, Primary Production, Education, Hospital/Medical, Parkland,
   Transport, Water, Other -- lets the frontend give water/transport mesh
   blocks a neutral colour instead of the canopy gradient).

2. TREE CANOPY PERCENTAGE per mesh block
   Victorian Dept of Transport and Planning, "Metropolitan Melbourne Urban
   Heat Islands and Urban Vegetation 2018" dataset, resource name
   HEATURBANHEAT2018 (this IS mesh-block granularity -- one record per
   2016 ABS mesh block, not the finer per-parcel "Vegetation Cover 2018"
   dataset, which is a different resource on a different page). Field
   PerAnyTree is already "percentage cover of any type of tree, height >
   3m" -- i.e. already the sum of the three height bands (3-10m / 10-15m /
   15m+), so no manual summation across height bands is needed, just read
   this one field.
   CC BY 4.0. Not behind a simple REST endpoint like the ABS layer --
   download it by hand once (see MANUAL DOWNLOAD below) and point this
   script at the unzipped folder. Only the .dbf (attribute table) is
   read -- this script uses ABS's geometry, not this dataset's own, so a
   partial/corrupt .shp/.shx in the download doesn't matter as long as the
   .dbf is intact.

   MANUAL DOWNLOAD (one-off, a few minutes):
   1. https://discover.data.vic.gov.au/dataset/metropolitan-melbourne-urban-heat-islands-and-urban-vegetation-2018
   2. Follow its link to the DataShare listing (md=ea69bd5e-3682-5326-b1ec-8e2964baa6a0),
      pick the "HEATURBANHEAT2018" resource, format Shapefile (SHP).
   3. Unzip anywhere, then pass that folder as --heat-shp below.

Run:
  pip install requests shapely pyproj pyshp

  # quick test first, over a small area (a few seconds, not a couple of
  # minutes) -- writes melbourne-canopy.test.geojson, never touches the
  # real melbourne-canopy.geojson or README.md:
  python build_canopy_heatmap.py --heat-shp /path/to/unzipped/HEATURBANHEAT2018 \
      --out-dir /path/to/Grow-Melbourne/frontend/public/canopy \
      --bbox 144.960,-37.808,144.975,-37.795

  # the real, full Greater Melbourne run, once the test run above looks right:
  python build_canopy_heatmap.py --heat-shp /path/to/unzipped/HEATURBANHEAT2018 \
      --out-dir /path/to/Grow-Melbourne/frontend/public/canopy

Writes (under --out-dir):
  melbourne-canopy.geojson
  README.md   -- source URLs, download date, field mapping, mesh block
                 edition, and a CC BY 4.0 attribution, filled in with this
                 run's actual values.

If the output geojson comes out over ~40MB even after simplification, this
script says so and prints the tippecanoe command to convert it to
melbourne-canopy.pmtiles instead -- it does not attempt that conversion
itself (tippecanoe is a separate binary, not a pip package, and isn't
reliably available on Windows outside WSL/Docker).
"""
import argparse
import json
import time
from datetime import date, datetime, timezone
from pathlib import Path

import requests
import shapefile  # pyshp
from pyproj import Transformer
from shapely.geometry import shape, mapping
from shapely.ops import transform as shapely_transform

ABS_MB_QUERY = "https://geo.abs.gov.au/arcgis/rest/services/ASGS2016/MB/FeatureServer/1/query"
"""MB_GEN layer -- see module docstring. Layer 2 on this same FeatureServer
is mesh block *points* (centroids only), not what we want; layer 1 (MB_GEN)
is the generalised polygon layer."""

GREATER_MELBOURNE_BBOX = (144.15, -38.6, 145.65, -37.45)
"""(lon_min, lat_min, lon_max, lat_max) covering Greater Melbourne. Filtering
the ABS query to this box server-side, rather than fetching all of Victoria
(~89,000 mesh blocks) and clipping locally, is why this script only pulls
around 50,000-60,000 features."""

METRIC_CRS = "EPSG:7855"  # GDA2020 / MGA zone 55 -- same choice engine/grey_to_green.py makes
SIMPLIFY_TOLERANCE_M = 8.0  # simplification tolerance in metres, chosen to keep file size down without losing visible detail
COORD_DECIMALS = 5  # ~1.1m precision at this latitude -- plenty for a web map, keeps the file small
PAGE_SIZE = 2000  # ABS FeatureServer's max per query


def fetch_abs_mesh_blocks(bbox: tuple[float, float, float, float]) -> list[dict]:
    """All Victorian MB_GEN mesh blocks intersecting bbox, as EPSG:4326
    GeoJSON Feature dicts with MB_CODE_2016 and MB_CATEGORY_NAME_2016 --
    paged, since the server caps each response at PAGE_SIZE features."""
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
        time.sleep(0.2)  # be polite to a shared government endpoint
    return features


def load_canopy_by_mb(heat_shp_dir: Path) -> dict[str, float]:
    """{MB_CODE_2016: PerAnyTree} from the unzipped HEATURBANHEAT2018
    shapefile's attribute table. Geometry in this file is never read --
    only sf.iterRecords(), which pyshp reads without touching the .shp."""
    shp_files = sorted(Path(heat_shp_dir).glob("*.shp"))
    if not shp_files:
        raise SystemExit(
            f"No .shp file found under {heat_shp_dir} -- unzip the "
            "HEATURBANHEAT2018 download there first (see this script's "
            "module docstring for where to get it)."
        )
    sf = shapefile.Reader(str(shp_files[0]))
    fields = [f[0] for f in sf.fields[1:]]  # sf.fields[0] is the deletion flag, not a real field

    def find_field(*candidates: str) -> str:
        for candidate in candidates:
            for f in fields:
                if f.lower() == candidate.lower():
                    return f
        raise SystemExit(
            f"None of {candidates} found in {shp_files[0].name}'s fields: "
            f"{fields}. The dataset's field names may have changed since "
            "this script was written -- check the data dictionary at "
            "https://www.planning.vic.gov.au/__data/assets/pdf_file/0016/630124/"
            "data-dictionary-vegetation-and-heat-mapping-metro-melbourne.pdf "
            "and update find_field()'s candidates."
        )

    mb_field = find_field("MB_CODE16", "MB_CODE_2016")
    canopy_field = find_field("PerAnyTree", "PerAnyTre")  # dbf fields truncate at 10 chars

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
            continue  # drop mesh blocks with no measured canopy figure rather than filling them with 0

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


README_TEMPLATE = """# melbourne-canopy.geojson

Generated {generated_at} by `build_canopy_heatmap.py`.

## Sources

- **Geometry, mesh block code, land-use category**: Australian Bureau of
  Statistics, ASGS 2016 Mesh Blocks (MB_GEN layer), fetched from
  https://geo.abs.gov.au/arcgis/rest/services/ASGS2016/MB/FeatureServer/1
  Fields used: `MB_CODE_2016` -> `mb`, `MB_CATEGORY_NAME_2016` -> `cat`.
- **Tree canopy percentage**: Victorian Department of Transport and
  Planning, "Metropolitan Melbourne Urban Heat Islands and Urban
  Vegetation 2018" (resource HEATURBANHEAT2018), downloaded {downloaded_at}
  from https://discover.data.vic.gov.au/dataset/metropolitan-melbourne-urban-heat-islands-and-urban-vegetation-2018
  Field `PerAnyTree` ("percentage cover of any type of tree, height > 3m",
  already the sum of the PerTr3_10m / PerTr10_15m / PerTr15mPl height
  bands) -> `canopy`, rounded to 1 decimal place.
- Both licensed CC BY 4.0.

## Mesh block edition

2016 ASGS mesh blocks (both sources use this edition; codes match exactly,
joined 1:1 on `MB_CODE_2016` / `MB_CODE16`).

## Method

1. Fetched every Victorian MB_GEN mesh block intersecting
   ({lon_min}, {lat_min}) - ({lon_max}, {lat_max}) (Greater Melbourne) via
   the ABS ArcGIS REST API, already reprojected to EPSG:4326 by the server.
2. Read `PerAnyTree` per mesh block from the DTP shapefile's attribute
   table (its own geometry was not used).
3. Joined on mesh block code. Mesh blocks with no canopy figure in the DTP
   dataset were dropped, not filled with 0.
4. Simplified each polygon ({tolerance}m tolerance, in EPSG:7855) and
   rounded coordinates to {decimals} decimal places.

## Counts

- {kept} mesh blocks in the output
- {dropped_no_canopy} dropped: no canopy figure in the DTP dataset
- {dropped_empty_geom} dropped: simplified to an empty geometry
- Output file size: {size_mb:.1f} MB
"""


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
        help="frontend/public/canopy in your checkout",
    )
    parser.add_argument(
        "--bbox",
        default=None,
        help=(
            "Override the fetch area for a quick test run: "
            "'lon_min,lat_min,lon_max,lat_max'. Omit for the real, full "
            "Greater Melbourne run. When set, the output is named "
            "melbourne-canopy.test.geojson instead of melbourne-canopy.geojson "
            "so a test run can never accidentally overwrite the real file. "
            "Example -- Carlton only, a few seconds instead of a couple of "
            "minutes: --bbox 144.960,-37.808,144.975,-37.795"
        ),
    )
    args = parser.parse_args()

    if args.bbox:
        bbox = tuple(float(x) for x in args.bbox.split(","))
        if len(bbox) != 4:
            raise SystemExit("--bbox needs exactly 4 comma-separated numbers: lon_min,lat_min,lon_max,lat_max")
        out_filename = "melbourne-canopy.test.geojson"
        print(f"TEST RUN over {bbox} -- writing to {out_filename}, not the real file")
    else:
        bbox = GREATER_MELBOURNE_BBOX
        out_filename = "melbourne-canopy.geojson"

    print("Fetching ABS mesh block boundaries...")
    abs_features = fetch_abs_mesh_blocks(bbox)

    print("Reading canopy percentages from the DTP shapefile...")
    canopy_by_mb = load_canopy_by_mb(args.heat_shp)

    print("Joining and simplifying...")
    features = build_features(abs_features, canopy_by_mb)
    dropped_no_canopy = sum(1 for f in abs_features if str(f["properties"]["MB_CODE_2016"]) not in canopy_by_mb)

    fc = {"type": "FeatureCollection", "features": features}

    args.out_dir.mkdir(parents=True, exist_ok=True)
    out_path = args.out_dir / out_filename
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(fc, f, separators=(",", ":"))  # no indent -- keep the file small
    size_mb = out_path.stat().st_size / (1024 * 1024)
    print(f"wrote {out_path} ({size_mb:.1f} MB)")

    if args.bbox:
        print("Test run -- not touching README.md (that's only written for the real, full run).")
    else:
        readme_path = args.out_dir / "README.md"
        readme_path.write_text(
            README_TEMPLATE.format(
                generated_at=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                downloaded_at=date.today().isoformat(),
                lon_min=bbox[0],
                lat_min=bbox[1],
                lon_max=bbox[2],
                lat_max=bbox[3],
                tolerance=SIMPLIFY_TOLERANCE_M,
                decimals=COORD_DECIMALS,
                kept=len(features),
                dropped_no_canopy=dropped_no_canopy,
                dropped_empty_geom=len(abs_features) - len(features) - dropped_no_canopy,
                size_mb=size_mb,
            ),
            encoding="utf-8",
        )
        print(f"wrote {readme_path}")

    if size_mb > 40:
        print(
            "\n>40MB even after simplification -- convert to PMTiles instead:\n"
            f"  tippecanoe -o {args.out_dir / 'melbourne-canopy.pmtiles'} "
            f"-Z8 -z14 --coalesce-densest-as-needed --extend-zooms-if-still-dropping "
            f"{out_path}\n"
            "tippecanoe is a separate binary (not pip-installable) -- on Windows, "
            "run it inside WSL or the tippecanoe Docker image. The frontend then "
            "loads the .pmtiles as a vector source instead of the .geojson; the "
            "mb/canopy/cat fields are unchanged."
        )
    elif size_mb > 20:
        print(
            f"\n{size_mb:.1f} MB is over the 20MB target but under the 40MB hard "
            "limit -- your call whether to also cut over to PMTiles now or ship "
            "this as-is."
        )


if __name__ == "__main__":
    main()
