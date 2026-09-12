"""
One-off: build engine2/data/grey_to_green/manifest.json from GeoJSON files
that were already exported before update_manifest() existed (carlton.geojson,
tarneit.geojson from before 2026-09-12) -- and backfill the `bbox` member
into those files too, since export_geojson() didn't write one back then.

New exports from build_grey_to_green.py call update_manifest() themselves,
so this script only needs to run once to catch up on old files. No network
access needed -- everything comes from the GeoJSON already on disk.

    python engine2/backfill_manifest.py
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from grey_to_green import update_manifest  # noqa: E402

DATA_DIR = Path(__file__).parent / "data" / "grey_to_green"


def _bbox_of(fc: dict):
    lons = [pt[0] for f in fc["features"] for pt in f["geometry"]["coordinates"]]
    lats = [pt[1] for f in fc["features"] for pt in f["geometry"]["coordinates"]]
    return [min(lons), min(lats), max(lons), max(lats)]


def main():
    paths = sorted(DATA_DIR.glob("*.geojson"))
    if not paths:
        print(f"no .geojson files found in {DATA_DIR}")
        return

    for path in paths:
        fc = json.loads(path.read_text(encoding="utf-8"))
        if "bbox" not in fc and fc["features"]:
            fc["bbox"] = _bbox_of(fc)
            path.write_text(json.dumps(fc), encoding="utf-8")
        update_manifest(DATA_DIR, path.stem, fc)
        print(f"  {path.stem}: {len(fc['features'])} features, bbox={fc.get('bbox')}")

    print(f"\nmanifest written -> {DATA_DIR / 'manifest.json'}")


if __name__ == "__main__":
    main()
