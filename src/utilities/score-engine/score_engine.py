"""
Grow Melbourne — priority scoring engine (algorithm only).

Reads raw resident reports (seed_reports.json) + per-suburb open data, and emits
the scored spots as src/data/demoSpots.ts, in the exact SpotDetail shape the TS
frontend already consumes. The TS integration layer is not touched.

Pipeline
  1. Time decay   each report's weight w = clamp(1 - age/TTL, 0, 1); TTL default 60d.
  2. Expiry       a spot with no active report (all w = 0) disappears.
  3. Demand       activeDemand = sum(w); ranked into a 0-100 percentile across
                  the currently-active spots (recency + volume).
  4. Environment  canopy gap, heat, density, disadvantage -> each ranked into a
                  0-100 percentile across ALL Melbourne suburbs (time-invariant).
  5. Score        weighted blend, renormalised over whatever inputs exist:
                  canopy gap 30 | heat 25 | density 15 | disadvantage 20 | demand 10.

Only demand decays. The environmental factors are suburb properties and never
expire — they rank the spots that still have active demand.

Sources: canopy/heat/tall/target = suburbs.ts + councils.ts (Vic. 2018 + Living
Melbourne / council strategies); density + SEIFA IRSD = ABS 2021 (abs_suburb_enrichment.csv).

Run:  py score_engine.py [--now YYYY-MM-DD] [--ttl-days 60]
"""
import argparse, csv, json, math, re
from collections import Counter
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).parent
REPO = Path(__file__).resolve().parents[3]  # repo root
SUBURBS_TS = REPO / "src/data/suburbs.ts"
COUNCILS_TS = REPO / "src/data/councils.ts"
ABS_CSV = HERE / "abs_suburb_enrichment.csv"
OUT_TS = REPO / "src/data/demoSpots.ts"

WEIGHTS = {"canopyGap": 0.30, "heat": 0.25, "density": 0.15, "disadvantage": 0.20, "demand": 0.10}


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


def percentiles(values):
    """value -> 0..100 percentile rank (mean of strictly-below and at-or-below)."""
    xs = sorted(values)
    n = len(xs)
    import bisect
    out = {}
    for v in set(values):
        below = bisect.bisect_left(xs, v)
        atmost = bisect.bisect_right(xs, v)
        out[v] = 100.0 * (below + atmost) / (2 * n)
    return out


def env_percentiles(ctx):
    gap = {k: max(0.0, c["goal"] - c["canopy"]) for k, c in ctx.items()}
    heat = {k: c["heat"] for k, c in ctx.items()}
    dens = {k: c["density"] for k, c in ctx.items() if c["density"] is not None}
    disadv = {k: -c["irsdScore"] for k, c in ctx.items() if c["irsdScore"] is not None}  # lower IRSD = higher priority

    pg, ph = percentiles(list(gap.values())), percentiles(list(heat.values()))
    pd, pa = percentiles(list(dens.values())), percentiles(list(disadv.values()))
    return {
        "canopyGap": {k: pg[v] for k, v in gap.items()},
        "heat": {k: ph[v] for k, v in heat.items()},
        "density": {k: pd[v] for k, v in dens.items()},
        "disadvantage": {k: pa[v] for k, v in disadv.items()},
    }


def weighted_score(parts):
    num = den = 0.0
    for key, w in WEIGHTS.items():
        s = parts.get(key)
        if s is not None:
            num += w * s
            den += w
    return round(num / den) if den else 0


def ts_lit(v):
    return "null" if v is None else v


def emit(spots):
    def obj(s):
        reasons = ",\n".join(f"      {json.dumps(k)}: {v}" for k, v in s["reasons"].items())
        descs = ",\n".join(
            f"      {{ text: {json.dumps(d['text'])}, at: {json.dumps(d['at'])} }}" for d in s["descriptions"]
        )
        sp, cx = s["scoreParts"], s["context"]
        return f"""  {{
    id: {json.dumps(s['id'])},
    lat: {s['lat']},
    lng: {s['lng']},
    street: {json.dumps(s['street'])},
    suburb: {json.dumps(s['suburb'])},
    suburbKey: {json.dumps(s['suburbKey'])},
    council: {json.dumps(s['council'])},
    reports: {s['reports']},
    supports: {s['supports']},
    firstReportedAt: {json.dumps(s['firstReportedAt'])},
    lastReportedAt: {json.dumps(s['lastReportedAt'])},
    reasons: {{
{reasons}
    }},
    score: {s['score']},
    scoreParts: {{
      canopyGap: {ts_lit(sp['canopyGap'])},
      heat: {ts_lit(sp['heat'])},
      density: {ts_lit(sp['density'])},
      disadvantage: {ts_lit(sp['disadvantage'])},
      demand: {ts_lit(sp['demand'])},
    }},
    context: {{
      canopy: {ts_lit(cx['canopy'])},
      councilTarget: {ts_lit(cx['councilTarget'])},
      targetYear: {cx['targetYear']},
      uhiVsMedian: {ts_lit(cx['uhiVsMedian'])},
      tall15mPlus: {ts_lit(cx['tall15mPlus'])},
      populationDensity: {ts_lit(cx['populationDensity'])},
      seifaIrsdDecile: {ts_lit(cx['seifaIrsdDecile'])},
    }},
    descriptions: [
{descs}
    ],
  }}"""

    header = ("// Generated by score_engine.py — do not edit by hand.\n"
              "// Priority = 30 canopy gap / 25 heat / 15 density / 20 disadvantage / 10 demand,\n"
              "// each a 0-100 percentile; demand decays over a 60-day report TTL.\n\n")
    body = ",\n".join(obj(s) for s in spots)
    OUT_TS.write_text(header + "import type { SpotDetail } from '@/types'\n\n"
                      f"export const DEMO_SPOTS: SpotDetail[] = [\n{body},\n]\n", encoding="utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--now", default="2026-08-30", help="reference 'today' (YYYY-MM-DD)")
    ap.add_argument("--ttl-days", type=int, default=60, help="report time-to-live in days")
    args = ap.parse_args()
    now = datetime.strptime(args.now, "%Y-%m-%d")
    ttl = args.ttl_days

    councils = parse_councils()
    ctx = parse_suburbs(councils)
    envp = env_percentiles(ctx)
    seed = json.loads((HERE / "seed_reports.json").read_text(encoding="utf-8"))["reports"]

    # fixed 150 m grid: a report's cell is decided by its coordinate alone, so a
    # spot keeps a stable identity as reports come and go (needed for decay/expiry).
    CELL_M = 150.0
    LAT_M = 111_000.0
    LNG_M = 111_000.0 * math.cos(math.radians(-37.81))  # metres per degree lng at Melbourne

    def cell_of(lat, lng):
        return (math.floor(lat * LAT_M / CELL_M), math.floor(lng * LNG_M / CELL_M))

    def mode(xs):
        return Counter(xs).most_common(1)[0][0]

    # decay every report, then bucket into fixed cells; a cell is a spot and it
    # exists only while it still holds at least one non-expired report.
    cells = {}
    for r in seed:
        age = (now - datetime.strptime(r["at"], "%Y-%m-%dT%H:%M:%SZ")).days
        w = max(0.0, min(1.0, 1 - age / ttl))
        cell = cells.setdefault(cell_of(r["lat"], r["lng"]), {"all": [], "active": []})
        cell["all"].append(r)
        if w > 0:
            cell["active"].append({**r, "w": w})

    active_cells = {k: v for k, v in cells.items() if v["active"]}
    expired = [mode([r["suburb"] for r in v["all"]]) for k, v in cells.items() if not v["active"]]

    demand_of = {k: sum(r["w"] for r in v["active"]) for k, v in active_cells.items()}
    demand_pct = percentiles(list(demand_of.values()))

    spots = []
    for (gx, gy), v in active_cells.items():
        rs = v["active"]
        sk = mode([r["suburbKey"] for r in rs])
        c = ctx[sk]
        parts = {
            "canopyGap": round(envp["canopyGap"][sk]),
            "heat": round(envp["heat"][sk]),
            "density": round(envp["density"][sk]) if sk in envp["density"] else None,
            "disadvantage": round(envp["disadvantage"][sk]) if sk in envp["disadvantage"] else None,
            "demand": round(demand_pct[demand_of[(gx, gy)]]),
        }
        ats = sorted(r["at"] for r in rs)
        reasons = {}
        for r in rs:
            reasons[r["reason"]] = reasons.get(r["reason"], 0) + 1
        descs = sorted(({"text": r["text"], "at": r["at"]} for r in rs if r["text"]), key=lambda d: d["at"])
        spots.append({
            "id": f"cell_{gx}_{gy}",
            "lat": round(sum(r["lat"] for r in rs) / len(rs), 5),
            "lng": round(sum(r["lng"] for r in rs) / len(rs), 5),
            "street": mode([r["street"] for r in rs]),
            "suburb": mode([r["suburb"] for r in rs]),
            "suburbKey": sk, "council": mode([r["council"] for r in rs]),
            "reports": len(rs), "supports": max(r["supports"] for r in rs),
            "firstReportedAt": ats[0], "lastReportedAt": ats[-1],
            "reasons": dict(sorted(reasons.items(), key=lambda kv: -kv[1])),
            "score": weighted_score(parts), "scoreParts": parts,
            "context": {
                "canopy": c["canopy"], "councilTarget": c["goal"], "targetYear": c["goalYear"],
                "uhiVsMedian": c["heat"], "tall15mPlus": c["tall"],
                "populationDensity": round(c["density"]) if c["density"] is not None else None,
                "seifaIrsdDecile": c["irsdDecile"],
            },
            "descriptions": descs,
        })

    spots.sort(key=lambda s: -s["score"])
    emit(spots)

    print(f"now={args.now}  ttl={ttl}d  active={len(spots)}  expired={len(expired)} ({', '.join(expired) or 'none'})")
    for s in spots:
        p = s["scoreParts"]
        print(f"  {s['score']:>3}  {s['suburb']:<13} reports={s['reports']}  "
              f"gap={p['canopyGap']} heat={p['heat']} dens={p['density']} disadv={p['disadvantage']} demand={p['demand']}")


if __name__ == "__main__":
    main()
