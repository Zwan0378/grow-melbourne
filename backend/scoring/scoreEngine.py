"""The priority scoring engine.

Turns stored resident reports plus the open data for each suburb into scored
spots. server/main.py calls load_context() once and build_spots() on every request.

How a score is built
  1. Decay    a report's weight falls from 1 to 0 over the TTL, 60 days by default.
  2. Expiry   a spot with no live report left disappears.
  3. Demand   the weights added up, then ranked 0-100 against the other live spots.
  4. Context  canopy gap, heat, density and disadvantage, each ranked 0-100
              against every Melbourne suburb. These never expire.
  5. Score    canopy gap 30 | heat 25 | disadvantage 20 | density 15 | demand 10,
              renormalised over whichever inputs exist.

Only demand decays. The context factors belong to the suburb, so they just rank
the spots that still have live demand.

Suburb data comes from data/context.json, which buildContext.py generates from
suburbs.ts, councils.ts and the ABS CSV.
"""
import json, math
from bisect import bisect_left, bisect_right
from collections import Counter
from datetime import datetime
from pathlib import Path

HERE = Path(__file__).parent
CONTEXT_JSON = HERE / "data/context.json"

WEIGHTS = {"canopyGap": 0.30, "heat": 0.25, "density": 0.15, "disadvantage": 0.20, "demand": 0.10}

def canonical_suburb_key(key, ctx):
    """Resolve a stored key against the current suburb data without changing reports."""
    # a key whose council was corrected since the report falls back to the suburb name alone
    entry = ctx.get(key) or ctx.get(key.split("--")[0])
    return entry["key"] if entry else None

def rank(values, against=None):
    """Rank each value 0-100 against the others, or against `against`. Ties land midway."""
    ordered = sorted((against if against is not None else values).values())
    n = len(ordered)
    return {
        key: 100.0 * (bisect_left(ordered, v) + bisect_right(ordered, v)) / (2 * n)
        for key, v in values.items()
    }

def env_percentiles(ctx):
    # every key gets its own percentile, ranked against the plain keys only, so a name shared by councils counts once
    base = {k: c for k, c in ctx.items() if "--" not in k}
    def pct(value, field=None):
        rows = lambda d: {k: value(c) for k, c in d.items() if field is None or c[field] is not None}
        return rank(rows(ctx), rows(base))
    return {
        "canopyGap": pct(lambda c: max(0.0, c["goal"] - c["canopy"])),
        "heat": pct(lambda c: c["heat"]),
        "density": pct(lambda c: c["density"], "density"),
        "disadvantage": pct(lambda c: -c["irsdScore"], "irsdScore"),
    }

def weighted_score(parts):
    num = den = 0.0
    for key, w in WEIGHTS.items():
        s = parts.get(key)
        if s is not None:
            num += w * s
            den += w
    return round(num / den) if den else 0

def load_context():
    """Load the suburb context. Run buildContext.py to regenerate the JSON."""
    ctx = json.loads(CONTEXT_JSON.read_text(encoding="utf-8"))
    return ctx, env_percentiles(ctx)

def build_spots(reports, ctx, envp, now, ttl=60):
    CELL_M = 150.0
    LAT_M = 111_000.0
    LNG_M = 111_000.0 * math.cos(math.radians(-37.81))

    def cell_of(lat, lng):
        return (math.floor(lat * LAT_M / CELL_M), math.floor(lng * LNG_M / CELL_M))

    def mode(xs):
        return Counter(xs).most_common(1)[0][0]

    cells = {}
    for r in reports:
        age = (now - datetime.strptime(r["at"], "%Y-%m-%dT%H:%M:%SZ")).days
        w = max(0.0, min(1.0, 1 - age / ttl))
        if w > 0:
            cells.setdefault(cell_of(r["lat"], r["lng"]), []).append({**r, "w": w})

    demand = rank({cell: sum(r["w"] for r in rs) for cell, rs in cells.items()})

    spots = []
    for (gx, gy), rs in cells.items():
        # a plain key from an older report counts with its council-qualified twin, so one entity gets the votes
        resolved = [(r, canonical_suburb_key(r["suburbKey"], ctx)) for r in rs]
        known = [key for _, key in resolved if key is not None]
        if not known:
            continue
        sk = mode(known)
        c = ctx[sk]
        identity_reports = [r for r, key in resolved if key == sk]
        parts = {
            "canopyGap": round(envp["canopyGap"][sk]),
            "heat": round(envp["heat"][sk]),
            "density": round(envp["density"][sk]) if sk in envp["density"] else None,
            "disadvantage": round(envp["disadvantage"][sk]) if sk in envp["disadvantage"] else None,
            "demand": round(demand[(gx, gy)]),
        }
        ats = sorted(r["at"] for r in rs)
        reasons = {}
        for r in rs:
            # a report can carry several reasons, stored in one column, so count each
            for reason in (part.strip() for part in r["reason"].split("|")):
                if reason:
                    reasons[reason] = reasons.get(reason, 0) + 1
        mid_lat = sum(r["lat"] for r in rs) / len(rs)
        mid_lng = sum(r["lng"] for r in rs) / len(rs)
        anchor = min(identity_reports, key=lambda r: (r["lat"] - mid_lat) ** 2 + ((r["lng"] - mid_lng) * LNG_M / LAT_M) ** 2)
        spots.append({
            "id": f"cell_{gx}_{gy}",
            "lat": round(anchor["lat"], 5),
            "lng": round(anchor["lng"], 5),
            "street": mode([r["street"] for r in identity_reports if r["street"]] or [None]),
            "suburb": c["name"],
            "suburbKey": sk, "council": c["councilName"],
            "reports": len(rs), "supports": max(r["supports"] for r in rs),
            "firstReportedAt": ats[0], "lastReportedAt": ats[-1],
            "reasons": dict(sorted(reasons.items(), key=lambda kv: -kv[1])),
            "score": weighted_score(parts), "scoreParts": parts,
            "context": {
                "canopy": c["canopy"], "councilTarget": c["goal"], "targetYear": c["goalYear"],
                "heat": c["heat"], "tall15mPlus": c["tall"], "ownFigure": c["own"],
                "populationDensity": round(c["density"]) if c["density"] is not None else None,
                "seifaIrsdDecile": c["irsdDecile"],
            },
        })

    spots.sort(key=lambda s: -s["score"])
    return spots
