# Grow Melbourne API

Wraps `scoring/scoreEngine.py` in the four endpoints the frontend calls.
`frontend/src/library/api.ts` is the only place the frontend talks to it.

Grey-to-Green (Epic 4) does not go through the API: the canopy data is a static
file under `frontend/public/canopy`, built by `canopy/buildCanopyBlocks.py` and
`canopy/buildCanopyHeat.py`, and address search goes from the browser to Photon.

## Run it

From this directory:

```bash
pip install -r requirements.txt
export DATABASE_URL=...
uvicorn server.main:app --reload --port 8000
```

Then, from `frontend/` in another terminal:

```bash
echo "VITE_API_BASE=http://localhost:8000" > .env.local
npm run dev
```

`DATABASE_URL` is required. The service refuses to start without it, and a
connection failure surfaces as an error rather than as stale data.

## Endpoints

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/api/spots` | — | `Spot[]` |
| POST | `/api/reports` | `ReportDraft` | `{ reference }` |
| POST | `/api/spots/{id}/support` | — | `{ supports, alreadyCounted }` |
| DELETE | `/api/spots/{id}/support` | — | `{ supports }` |

The shapes are the TypeScript interfaces in `frontend/src/types/index.ts`. Spot ids
are the score engine's grid cells (`cell_<x>_<y>`), so a location keeps the same id
as reports arrive and expire; an id in any other form is a 404 before the database
is touched.

`ReportDraft` carries the point, the reason, the suburb key and the street the
browser looked up for the pin (`null` when the address service had nothing). The
report's time is the server's clock, never the browser's.

The support endpoints need an `X-Client-Id` header: a random id the browser keeps
in local storage (see `clientId()` in `api.ts`). Without it the request is a 422.

There is no per-spot GET: `/api/spots` already returns every field the detail
panel and the petition PDF use, so the frontend selects from the list it holds.

`GM_ALLOWED_ORIGINS` sets the CORS allow-list, comma separated. It defaults to
the two local dev origins, so deploying means setting it to the real site.

Every request rebuilds the spots from the reports of the last 60 days: decay,
150 m grid clustering, percentile ranking against all Melbourne suburbs, then the
weighted blend. Suburb context is read once at startup from
`scoring/data/context.json`, which `scoring/buildContext.py` generates from the
frontend's `suburbs.ts`, `councils.ts` and the ABS CSV.

## Storage

`server/store.py` defines `ReportStore` — four methods, nothing else in the
service knows how storage works:

```python
add_report(report) -> str             # persist, return the GM-#### reference
snapshot(days) -> (reports, counts)   # reports from the last `days` days, oldest first,
                                      # and the support count per spot id, on one connection
add_support(spot_id, client)          # -> False if this client already supported it
remove_support(spot_id, client)       # -> False if this client had not supported it
```

`PostgresReportStore` is the only implementation. There is deliberately no
offline fallback: if the database is unreachable the request fails (within the
five-second connect timeout), so a misconfigured deployment is visible instead
of quietly serving stale data.

`scoring/data/seedReports.json` holds the 59 reports the project started with. They were
derived once from the curated demo locations, then committed. Nothing in the
running service reads it — it is the data you load into a fresh database after
running `schema.sql`, with `scoring/loadSeedReports.py`.

To swap in another database, implement the same four methods and change the one
line in `server/main.py` that constructs `STORE`. A report row is:

```
lat, lng, street, suburb, suburbKey, council, supports, at, reason
```

`at` is `YYYY-MM-DDTHH:MM:SSZ`, set by the server when the report arrives.

`scoring/fillStreets.py` backfills the street for rows saved without one.

## Privacy

No account, name, email or phone is collected; `ReportDraft` has no field for
one. The support endpoint needs to count a person once, so the browser sends a
random id it made for itself and the server stores a salted SHA-256 of it,
truncated to 32 characters. That value is used only to detect a repeat click on
the same spot, and to let the same person withdraw a support they entered by
mistake. It carries no address or device detail and is not attached to reports.
