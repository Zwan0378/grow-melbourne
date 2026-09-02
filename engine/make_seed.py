"""Turns the curated demoSpots.ts into one row per resident report.

A backend stores each report on its own, with its own timestamp. demoSpots.ts
only has the totals, so each spot's report count is split back into single
reports: the written descriptions become real reports, and the rest are spread
evenly between the first and last report dates.

Run once. After that score_engine.py reads seed_reports.json.
"""
import json, re
from datetime import datetime
from pathlib import Path

DEMO = Path(__file__).resolve().parents[1] / "src/data/demoSpots.ts"
OUT = Path(__file__).parent / "seed_reports.json"


def iso(dt):
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def parse(dt):
    return datetime.strptime(dt, "%Y-%m-%dT%H:%M:%SZ")


def field(body, name, cast=str):
    m = re.search(rf"{name}: '([^']*)'", body) or re.search(rf"{name}: (-?[\d.]+)", body)
    return cast(m.group(1))


text = DEMO.read_text(encoding="utf-8")
blocks = re.findall(r"\{\s*id: '(spot_\d+)',(.*?)\n  \},", text, re.S)

reports = []
for sid, body in blocks:
    n = int(field(body, "reports", float))
    first, last = parse(field(body, "firstReportedAt")), parse(field(body, "lastReportedAt"))

    reasons_block = re.search(r"reasons: \{(.*?)\}", body, re.S).group(1)
    reason_hist = {r: int(c) for r, c in re.findall(r"'([^']+)': (\d+)", reasons_block)}
    reason_pool = [r for r, c in reason_hist.items() for _ in range(c)]

    desc_block = re.search(r"descriptions: \[(.*?)\]", body, re.S).group(1)
    descs = re.findall(r"text: '(.*?)', at: '([^']*)'", desc_block)

    # Timestamps span first..last, so lastReportedAt always holds
    if n == 1:
        stamps = [first]
    else:
        step = (last - first) / (n - 1)
        stamps = [first + step * i for i in range(n)]

    # Give each description to the report closest to its date, one each
    text_at = [None] * n
    taken = set()
    for t, at in sorted(descs, key=lambda d: d[1]):
        d = parse(at)
        order = sorted(range(n), key=lambda i: abs((stamps[i] - d).total_seconds()))
        slot = next((i for i in order if i not in taken), order[0])
        taken.add(slot)
        text_at[slot] = t

    meta = {
        "lat": field(body, "lat", float),
        "lng": field(body, "lng", float),
        "street": field(body, "street"),
        "suburb": field(body, "suburb"),
        "suburbKey": field(body, "suburbKey"),
        "council": field(body, "council"),
        "supports": int(field(body, "supports", float)),  # deprecated Epic-4 field, passthrough
    }
    for i, ts in enumerate(stamps):
        reports.append({**meta, "at": iso(ts),
                        "reason": reason_pool[i % len(reason_pool)], "text": text_at[i]})

OUT.write_text(json.dumps({"reports": reports}, indent=2), encoding="utf-8")
print(f"wrote {OUT.name}: {len(reports)} reports")
