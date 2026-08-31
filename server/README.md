# Grow Melbourne API

Wraps `src/utilities/score-engine/score_engine.py` in the four endpoints the
frontend calls. No frontend code changes: set `VITE_API_BASE` and
`src/utilities/api.ts` switches from the bundled `DEMO_SPOTS` to live data.

## Run it

```bash
pip install -r server/requirements.txt
uvicorn server.app:app --reload --port 8000
```

Then, in another terminal:

```bash
echo "VITE_API_BASE=http://localhost:8000" > .env.local
npm run dev
```

Without `VITE_API_BASE` the site keeps using the generated `src/data/demoSpots.ts`,
so the two modes can be compared side by side.

## Endpoints

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/api/spots` | — | `Spot[]` |
| POST | `/api/reports` | `ReportDraft` | `{ reference }` |
| POST | `/api/spots/{id}/support` | — | `{ supports, alreadyCounted }` |
| DELETE | `/api/spots/{id}/support` | — | `{ supports }` |

The shapes are the TypeScript interfaces in `src/types/index.ts`. Spot ids are
the score engine's grid cells (`cell_<x>_<y>`), so a location keeps the same id
as reports arrive and expire.

There is no per-spot GET: `/api/spots` already returns every field the detail
panel and the petition PDF use, so the frontend selects from the list it holds.

`GM_ALLOWED_ORIGINS` sets the CORS allow-list, comma separated. It defaults to
the two local dev origins, so deploying means setting it to the real site.

Every request rebuilds the spots from the stored reports: decay, 150 m grid
clustering, percentile ranking against all 503 Melbourne suburbs, then the
weighted blend. Suburb context and the environmental percentiles are parsed once
at startup.

## The database is not written yet

`server/store.py` defines `ReportStore` — five methods, nothing else in the
service knows how storage works:

```python
add_report(report) -> str        # persist, return the GM-#### reference
all_reports() -> list[dict]      # every report ever stored, oldest first
add_support(spot_id, client)     # -> False if this client already supported it
remove_support(spot_id, client)  # -> False if this client had not supported it
supports() -> dict[str, int]     # support count per spot id
```

`JsonReportStore` is a placeholder: one JSON file under `server/data/`, seeded
from `seed_reports.json` on first run, not safe for concurrent writers. It is
gitignored.

To swap in a real database, implement the same five methods and change the one
line in `app.py` that constructs `STORE`. A report row is:

```
lat, lng, street, suburb, suburbKey, council, supports, at, reason
```

`at` must be `YYYY-MM-DDTHH:MM:SSZ` — `canonical_time()` in `app.py` normalises
whatever the browser sends before it reaches the store.

`all_reports()` returning everything is fine at this scale. If the table grows,
filter to the TTL window (60 days) in SQL and the rest of the pipeline is
unaffected — expired reports only exist to be dropped.

## Privacy

No account, name, email or phone is collected; `ReportDraft` has no field for
one. The support endpoint needs to count a person once, so it stores a salted
SHA-256 of the caller's IP and user agent, truncated to 32 characters. That is
a one-way value used only to detect a repeat click on the same spot, and to let
the same person withdraw a support they entered by mistake. It is not reversible
to an address and is not attached to reports.
