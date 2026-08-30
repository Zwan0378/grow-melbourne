"""
Turn the curated demoSpots.ts into a raw, per-report seed fixture.

A backend would store individual resident reports (each with a timestamp) and
an assignment to a spot. demoSpots.ts only has the aggregate, so here we explode
each spot's `reports` count into individual reports: the description entries
become real reports (they carry text + timestamp), and the remaining reports are
spread evenly between firstReportedAt and lastReportedAt. Reasons are dealt out
from the reason histogram.

Output: seed_reports.json  (grouped by spot; clustering/assignment is upstream)
Run once; score_engine.py consumes the JSON from then on.
"""
import json, re
from datetime import datetime
from pathlib import Path

DEMO = Path(__file__).resolve().parents[3] / "src/data/demoSpots.ts"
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

spots = []
for sid, body in blocks:
    n = int(field(body, "reports", float))
    first, last = parse(field(body, "firstReportedAt")), parse(field(body, "lastReportedAt"))

    reasons_block = re.search(r"reasons: \{(.*?)\}", body, re.S).group(1)
    reason_hist = {r: int(c) for r, c in re.findall(r"'([^']+)': (\d+)", reasons_block)}
    reason_pool = [r for r, c in reason_hist.items() for _ in range(c)]

    desc_block = re.search(r"descriptions: \[(.*?)\]", body, re.S).group(1)
    descs = re.findall(r"text: '(.*?)', at: '([^']*)'", desc_block)

    # report timestamps span first..last so lastReportedAt is always honoured
    if n == 1:
        stamps = [first]
    else:
        step = (last - first) / (n - 1)
        stamps = [first + step * i for i in range(n)]

    # attach each description's text to the report nearest its date (one each)
    text_at = [None] * n
    taken = set()
    for t, at in sorted(descs, key=lambda d: d[1]):
        d = parse(at)
        order = sorted(range(n), key=lambda i: abs((stamps[i] - d).total_seconds()))
        slot = next((i for i in order if i not in taken), order[0])
        taken.add(slot)
        text_at[slot] = t

    reports = [
        {"at": iso(ts), "reason": reason_pool[i % len(reason_pool)], "text": text_at[i]}
        for i, ts in enumerate(stamps)
    ]

    spots.append({
        "id": sid,
        "lat": field(body, "lat", float),
        "lng": field(body, "lng", float),
        "street": field(body, "street"),
        "suburb": field(body, "suburb"),
        "suburbKey": field(body, "suburbKey"),
        "council": field(body, "council"),
        "supports": int(field(body, "supports", float)),  # deprecated Epic-4 field, passthrough
        "reports": reports,
    })

OUT.write_text(json.dumps({"spots": spots}, indent=2), encoding="utf-8")
print(f"wrote {OUT.name}: {len(spots)} spots, {sum(len(s['reports']) for s in spots)} reports")
