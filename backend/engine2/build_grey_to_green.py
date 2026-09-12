"""
Phase 1 CLI: export a per-street Grey-to-Green GeoJSON for one council/area.

    pip install requests shapely pyproj  # already installed if you did Phase 0
    python engine2/build_grey_to_green.py --name carlton --bbox 144.960 -37.808 144.975 -37.795

Writes engine2/data/grey_to_green/<name>.geojson -- a FeatureCollection of
street LineStrings, each with a `grade` (1-5) property for the frontend to
colour by. See grey_to_green.py's module docstring for the method (corridor
width by road class, crown-union canopy, what counts as "green").

Also updates engine2/data/grey_to_green/manifest.json with this area's bbox
and stats -- server/grey_to_green.py serves both of these over
/api/grey-to-green/areas and /api/grey-to-green/{area}, so re-running this
for a new area is the whole deploy step (commit the new .geojson +
manifest.json, nothing else to wire up).

Also prints a neighbourhood-score sanity check (US1) at a few radii -- see
demo_neighborhood_scores below and grey_to_green.neighborhood_green_rate.
"""
import argparse
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from grey_to_green import (  # noqa: E402
    DEFAULT_NEIGHBORHOOD_RADIUS_M,
    METRIC_CRS,
    build_geometries,
    compute_street_greenery,
    export_geojson,
    export_green_layers,
    fetch_osm,
    fetch_trees,
    neighborhood_green_rate,
    update_manifest,
)
from pyproj import Transformer  # noqa: E402

OUT_DIR = Path(__file__).parent / "data" / "grey_to_green"

# Sanity-check the US1 neighbourhood aggregation against a couple of named
# streets, if they're in this bbox. Not a real test suite -- just a quick
# "does this look like the real place" check while there's no frontend to
# eyeball it in yet. Carlton's Canning Street (leafy, wide central median)
# should come out visibly greener than Lygon Street (dining strip, few
# street trees) -- if it doesn't, something in the pipeline is off.
# Only meaningful for Carlton itself -- pass --sample-streets for any other
# area (see inspect_geojson.py to find a real contrasting pair first).
DEFAULT_DEMO_STREETS = ["Lygon Street", "Canning Street"]


# 200m is the team's chosen default (see grey_to_green.DEFAULT_NEIGHBORHOOD_RADIUS_M);
# 400/800 stay here only for comparison, to keep that decision visibly justified.
DEMO_RADII_M = [DEFAULT_NEIGHBORHOOD_RADIUS_M, 400, 800]


def demo_neighborhood_scores(results, street_names):
    to_geographic = Transformer.from_crs(METRIC_CRS, "EPSG:4326", always_xy=True)
    print(f"\nneighbourhood score sanity check (radii: {DEMO_RADII_M}m, default={DEFAULT_NEIGHBORHOOD_RADIUS_M:.0f}m):")
    total_streets = len(results)
    for name in street_names:
        candidates = [r for r in results if r["name"] == name]
        if not candidates:
            print(f"  {name}: not in this bbox, skipped")
            continue
        sample = candidates[len(candidates) // 2]
        centroid = sample["line_metric"].centroid
        lon, lat = to_geographic.transform(centroid.x, centroid.y)
        print(f"  near {name} ({lat:.5f}, {lon:.5f}):")
        for radius in DEMO_RADII_M:
            score = neighborhood_green_rate((lon, lat), results, radius_m=radius)
            if score:
                pct_of_bbox = score["streets_considered"] / total_streets
                print(
                    f"    {radius:>4}m: green_rate={score['green_rate']:.2%} grade={score['grade']} "
                    f"({score['streets_considered']} streets, {pct_of_bbox:.0%} of this whole test bbox)"
                )
            else:
                print(f"    {radius:>4}m: no streets in range")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--name", required=True, help="output filename stem, e.g. carlton")
    parser.add_argument(
        "--bbox",
        required=True,
        nargs=4,
        type=float,
        metavar=("MIN_LON", "MIN_LAT", "MAX_LON", "MAX_LAT"),
    )
    parser.add_argument(
        "--sample-streets",
        nargs="+",
        default=None,
        metavar="STREET_NAME",
        help=(
            "Street name(s) to run the neighbourhood-score sanity check on. "
            f"Defaults to {DEFAULT_DEMO_STREETS} (Carlton only -- for any other "
            "area, run inspect_geojson.py on the output first to find a real "
            "contrasting pair, then re-run with e.g. "
            '--sample-streets "Sayers Road" "Derrimut Road").'
        ),
    )
    args = parser.parse_args()

    t0 = time.monotonic()
    print(f"fetching trees for bbox {args.bbox}...")
    trees_fc = fetch_trees(tuple(args.bbox))
    print(f"  {len(trees_fc['features'])} trees")

    print("fetching OSM roads/parks...")
    osm = fetch_osm(tuple(args.bbox))
    print(f"  {len(osm.get('elements', []))} elements")

    print("building geometries...")
    tree_circles, streets, green_areas = build_geometries(trees_fc, osm)
    print(f"  {len(tree_circles)} tree crowns, {len(streets)} streets, {len(green_areas)} parks/grass")

    print("computing green rate per street...")
    results = compute_street_greenery(streets, tree_circles, green_areas)

    demo_neighborhood_scores(results, args.sample_streets or DEFAULT_DEMO_STREETS)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OUT_DIR / f"{args.name}.geojson"
    fc = export_geojson(results, out_path)
    update_manifest(OUT_DIR, args.name, fc)

    green_layers_path = OUT_DIR / f"{args.name}.green.geojson"
    green_fc = export_green_layers(tree_circles, green_areas, green_layers_path)

    grades = [r["grade"] for r in results]
    grade_counts = {g: grades.count(g) for g in sorted(set(grades))}
    rates = [r["green_rate"] for r in results]

    print(f"\ndone in {time.monotonic() - t0:.1f}s")
    print(f"  {len(results)} streets scored, saved -> {out_path}")
    print(f"  green_rate: min {min(rates):.2%}, max {max(rates):.2%}, mean {sum(rates)/len(rates):.2%}")
    print(f"  grade distribution (1=greyest, 5=greenest): {grade_counts}")
    layer_names = [f["properties"]["layer"] for f in green_fc["features"]]
    print(f"  canopy/park layers -> {green_layers_path} ({layer_names or 'none -- empty bbox'})")


if __name__ == "__main__":
    main()
