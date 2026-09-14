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


def rank(values):
    """Rank each value 0-100 against the others. Ties land midway."""
    ordered = sorted(values.values())
    n = len(ordered)
    return {
        key: 100.0 * (bisect_left(ordered, v) + bisect_right(ordered, v)) / (2 * n)
        for key, v in values.items()
    }


def env_percentiles(ctx):
    return {
        "canopyGap": rank({k: max(0.0, c["goal"] - c["canopy"]) for k, c in ctx.items()}),
        "heat": rank({k: c["heat"] for k, c in ctx.items()}),
        "density": rank({k: c["density"] for k, c in ctx.items() if c["density"] is not None}),
        # a lower IRSD score means more disadvantage, so negate it before ranking
        "disadvantage": rank({k: -c["irsdScore"] for k, c in ctx.items() if c["irsdScore"] is not None}),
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
    # A fixed 150 m grid. The cell comes from the coordinate alone, so a spot keeps
    # the same id as reports come and go.
    CELL_M = 150.0
    LAT_M = 111_000.0
    LNG_M = 111_000.0 * math.cos(math.radians(-37.81))  # metres per degree lng at Melbourne

    def cell_of(lat, lng):
        return (math.floor(lat * LAT_M / CELL_M), math.floor(lng * LNG_M / CELL_M))

    def mode(xs):
        return Counter(xs).most_common(1)[0][0]

    # Decay every report and drop the expired ones, then group what is left into
    # cells. A cell is a spot, so a cell with no live report simply never appears.
    cells = {}
    for r in reports:
        age = (now - datetime.strptime(r["at"], "%Y-%m-%dT%H:%M:%SZ")).days
        w = max(0.0, min(1.0, 1 - age / ttl))
        if w > 0:
            cells.setdefault(cell_of(r["lat"], r["lng"]), []).append({**r, "w": w})

    demand = rank({cell: sum(r["w"] for r in rs) for cell, rs in cells.items()})

    spots = []
    for (gx, gy), rs in cells.items():
        # A suburb missing from the context has no figures to score with, so its
        # reports cannot make a spot; the other suburbs in the cell still count.
        known = [r["suburbKey"] for r in rs if r["suburbKey"] in ctx]
        if not known:
            continue
        sk = mode(known)
        c = ctx[sk]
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
            reasons[r["reason"]] = reasons.get(r["reason"], 0) + 1
        # The spot sits on the report closest to the middle of the cell, never on an
        # averaged point that could fall on a roof between two reports.
        mid_lat = sum(r["lat"] for r in rs) / len(rs)
        mid_lng = sum(r["lng"] for r in rs) / len(rs)
        anchor = min(rs, key=lambda r: (r["lat"] - mid_lat) ** 2 + ((r["lng"] - mid_lng) * LNG_M / LAT_M) ** 2)
        spots.append({
            "id": f"cell_{gx}_{gy}",
            "lat": round(anchor["lat"], 5),
            "lng": round(anchor["lng"], 5),
            "street": mode([r["street"] for r in rs if r["street"]] or [None]),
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
        })

    spots.sort(key=lambda s: -s["score"])
    return spots
