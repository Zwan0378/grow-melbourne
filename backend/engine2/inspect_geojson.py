"""
Quick sanity-check for a Grey-to-Green GeoJSON export: which named streets
came out greenest/greyest, so a human who knows the area can eyeball whether
the pipeline's output matches what's actually on the ground.

This is the same kind of spot-check we did for Carlton (Canning St visibly
greener than Lygon St) -- but generalised so it works on any area without
already knowing which two streets make a good contrasting pair. Run it,
pick a plausible-looking pair from the top/bottom lists, then optionally
re-run build_grey_to_green.py with --sample-streets to get the full
neighbourhood-radius comparison for that pair.

No third-party dependencies -- safe to run anywhere Python 3 is installed,
even without shapely/pyproj/requests.

    python engine2/inspect_geojson.py engine2/data/grey_to_green/tarneit.geojson
    python engine2/inspect_geojson.py engine2/data/grey_to_green/tarneit.geojson --top 8
"""
import argparse
import json
from collections import defaultdict
from pathlib import Path


def aggregate_by_name(features):
    """A street is usually split into several OSM way segments (one per
    intersection-to-intersection block). Group by name and area-weight the
    green_rate so a long street with one leafy block and three bare ones
    doesn't get judged on whichever segment happened to load first."""
    by_name = defaultdict(lambda: {"corridor_area_m2": 0.0, "green_area_m2": 0.0, "highway": None, "segments": 0})
    unnamed = 0
    for f in features:
        p = f["properties"]
        name = p.get("name")
        if not name:
            unnamed += 1
            continue
        entry = by_name[name]
        entry["corridor_area_m2"] += p["corridor_area_m2"]
        entry["green_area_m2"] += p["green_area_m2"]
        entry["highway"] = entry["highway"] or p.get("highway")
        entry["segments"] += 1

    rows = []
    for name, e in by_name.items():
        rate = e["green_area_m2"] / e["corridor_area_m2"] if e["corridor_area_m2"] else 0.0
        rows.append({"name": name, "green_rate": rate, "highway": e["highway"], "segments": e["segments"]})
    return rows, unnamed


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("geojson", type=Path, help="output of build_grey_to_green.py")
    parser.add_argument("--top", type=int, default=5, help="how many streets to show at each end (default 5)")
    args = parser.parse_args()

    data = json.loads(args.geojson.read_text(encoding="utf-8"))
    features = data["features"]
    rows, unnamed = aggregate_by_name(features)
    rows.sort(key=lambda r: r["green_rate"])

    print(f"{args.geojson.name}: {len(features)} street segments, {len(rows)} named streets "
          f"({unnamed} unnamed segments skipped)")

    print(f"\ngreyest {min(args.top, len(rows))} named streets (spot-check: does this match the area?):")
    for r in rows[: args.top]:
        print(f"  {r['green_rate']:>6.1%}  {r['name']}  ({r['highway']}, {r['segments']} segment(s))")

    print(f"\ngreenest {min(args.top, len(rows))} named streets:")
    for r in rows[-args.top:][::-1]:
        print(f"  {r['green_rate']:>6.1%}  {r['name']}  ({r['highway']}, {r['segments']} segment(s))")


if __name__ == "__main__":
    main()
