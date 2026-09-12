"""Builds the suburb context the scoring engine reads.

Parses the canonical open data in the frontend's suburbs.ts and councils.ts,
merges the ABS figures, and writes engine1/data/context.json.

The frontend keeps the single source of truth. The backend reads only the JSON
this script produces, so it never has to reach into the frontend at run time.

Run it again whenever suburbs.ts, councils.ts or the ABS CSV changes.

Run:  python backend/engine1/build_context.py
"""
import csv
import json
import re
from pathlib import Path

HERE = Path(__file__).parent
REPO = Path(__file__).resolve().parents[2]
SUBURBS_TS = REPO / "frontend/src/data/suburbs.ts"
COUNCILS_TS = REPO / "frontend/src/data/councils.ts"
ABS_CSV = HERE / "abs_suburb_stats.csv"
OUT_JSON = HERE / "data/context.json"


def slug(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower())


def council_slug(name):  # councils.ts: replace(/[^a-z]+/g, '-')
    return re.sub(r"[^a-z]+", "-", name.lower())


def parse_councils():
    text = COUNCILS_TS.read_text(encoding="utf-8")
    out = {}
    # ['Name', 'Region', canopy, heat, tall, goal, goalYear, ...]
    rowpat = r"\['([^']+)', '[^']+', (-?[\d.]+), (-?[\d.]+), (-?[\d.]+), (-?[\d.]+), (\d+),"
    for name, canopy, heat, tall, goal, goalYear in re.findall(rowpat, text):
        out[council_slug(name)] = {"name": name, "canopy": float(canopy), "heat": float(heat),
                                   "tall": float(tall), "goal": float(goal), "goalYear": int(goalYear)}
    return out


def parse_suburbs(councils):
    text = SUBURBS_TS.read_text(encoding="utf-8")
    rows = re.findall(r"'([^'|]+\|\d{3,4}\|[a-z-]+\|[^']*)'", text)
    ctx = {}
    for r in rows:
        p = r.split("|")
        name, cid = p[0], p[2]
        canopy, heat, tall = float(p[3]), float(p[4]), float(p[5])
        c = councils[cid]
        own = canopy >= 0
        ctx[slug(name)] = {
            "name": name, "councilName": c["name"], "goal": c["goal"], "goalYear": c["goalYear"],
            "canopy": canopy if own else c["canopy"],
            "heat": heat if own else c["heat"],
            "tall": tall if own else c["tall"],
            "density": None, "irsdScore": None, "irsdDecile": None,
        }
    with open(ABS_CSV, encoding="utf-8") as f:
        for row in csv.DictReader(f):
            sk = row["suburbKey"]
            if sk in ctx:
                ctx[sk]["density"] = float(row["density_per_km2"]) if row["density_per_km2"] else None
                ctx[sk]["irsdScore"] = float(row["irsd_score"]) if row["irsd_score"] else None
                ctx[sk]["irsdDecile"] = int(row["irsd_decile"]) if row["irsd_decile"] else None
    return ctx


def main():
    ctx = parse_suburbs(parse_councils())
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(ctx, indent=1, sort_keys=True), encoding="utf-8")
    print(f"wrote {OUT_JSON.relative_to(REPO)}  ({len(ctx)} suburbs)")


if __name__ == "__main__":
    main()
