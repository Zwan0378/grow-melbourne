# Grow Melbourne API

Wraps `engine1/score_engine.py` in the nine endpoints the frontend calls.
`frontend/src/library/api.ts` is the only place the frontend talks to it.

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
| GET | `/api/geocode?q=` | — | `{ lat, lng, displayName }` |
| GET | `/api/grey-to-green/areas` | — | `{ area, bbox, streetCount, meanGreenRate, generatedAt }[]` |
| GET | `/api/grey-to-green/neighborhood?lat=&lng=` | — | `{ green_rate, grade, streets_considered, radius_m, area } \| null` |
| GET | `/api/grey-to-green/{area}` | — | GeoJSON `FeatureCollection` of street `LineString`s |
| GET | `/api/grey-to-green/{area}/green-layers` | — | GeoJSON `FeatureCollection` of 0-2 canopy/park `Polygon`s |
| POST | `/api/reports` | `ReportDraft` | `{ reference }` |
| POST | `/api/spots/{id}/support` | — | `{ supports, alreadyCounted }` |
| DELETE | `/api/spots/{id}/support` | — | `{ supports }` |

`/api/geocode` is forward geocoding for the address search box (`q` is a free-text
address). 400 if `q` is missing/blank, 404 if nothing matched, 502 if Nominatim
itself couldn't be reached -- those are different failures and the frontend should
show different messages for them. Results are restricted to the same lat/lng box
`ReportDraft` validates against, so an address with the same name outside Melbourne
won't match. Backed by the public Nominatim instance: throttled to 1 request/second
process-wide and cached in memory, per its usage policy
(https://operations.osmfoundation.org/policies/nominatim/). Not for batch/bulk
geocoding -- see `server/geocode.py`'s module docstring. `frontend/src/types/index.ts`
doesn't have a type for this response yet; the shapes for the other four endpoints
are the TypeScript interfaces there. Spot ids are
the score engine's grid cells (`cell_<x>_<y>`), so a location keeps the same id
as reports arrive and expire.

There is no per-spot GET: `/api/spots` already returns every field the detail
panel and the petition PDF use, so the frontend selects from the list it holds.

`/api/grey-to-green/*` serves the Epic 4 canopy layer -- static, offline-generated
data, not computed per request. `server/for_engine2/grey_to_green.py` just reads whatever
is under `engine2/data/grey_to_green/` (one `<area>.geojson` per pilot area plus
a `manifest.json` index) and returns it. New data comes from re-running
`engine2/build_grey_to_green.py`, which writes both the `.geojson` and updates
`manifest.json` -- there is nothing else to wire up server-side. Call
`/api/grey-to-green/areas` first: it returns each covered area's `bbox` and
stats without downloading the full dataset, so the frontend can tell whether
a searched address falls inside a pilot area or should fall back to the
suburb-level `canopy` figure already in each spot's `context`
(`neighborhood_green_rate()` in `engine2/grey_to_green.py` returns `None` for
points outside every covered bbox -- that `None` is this fallback's trigger).
`/api/grey-to-green/{area}` 404s for an area not in that list. **Because
Vercel's serverless functions only see what's committed, the `.geojson` files
and `manifest.json` under `engine2/data/grey_to_green/` are data the API
depends on at runtime, not build output -- they are intentionally not
gitignored, unlike `engine2/phase0_data/`.**

`/api/grey-to-green/neighborhood?lat=&lng=` is the address-level score (Epic 4
DoD, US1): what the frontend calls right after `/api/geocode` resolves a
searched address, to get that address's own Grey-to-Green score rather than
the whole area's street layer. It returns `null` (not a 404) when the point
isn't covered by any pilot area yet -- same fallback-to-suburb-canopy signal
as above, just checked server-side against the manifest's `bbox`es instead of
requiring the frontend to do that check itself first. Still no per-request
Vicmap/OSM fetch: it re-derives the score from the already-exported
per-street GeoJSON (`engine2.grey_to_green.neighborhood_score_from_geojson`) --
a coordinate reprojection and a weighted average over numbers that are
already sitting on disk.

`/api/grey-to-green/{area}/green-layers` is the canopy/park polygon layer for
one area -- a unioned tree-crown shape and a unioned park/grass shape (each
its own `Feature`, `properties.layer` is `"canopy"` or `"park"`; either or
both can be missing from a bbox with nothing to show), so the frontend can
render canopy/park extent as actual shapes rather than only implying it
through a street's colour grade. Written by `build_grey_to_green.py`
alongside the main `.geojson` (`engine2.grey_to_green.export_green_layers`).
Existing pilot areas built before this existed don't have one yet -- re-run
`build_grey_to_green.py` for them to backfill it; there's no cheap patch like
`update_manifest()`'s backfill, since the raw tree/park geometry behind this
layer isn't persisted anywhere else once the pipeline run finishes.

`GM_ALLOWED_ORIGINS` sets the CORS allow-list, comma separated. It defaults to
the two local dev origins, so deploying means setting it to the real site.

Every request rebuilds the spots from the stored reports: decay, 150 m grid
clustering, percentile ranking against all 503 Melbourne suburbs, then the
weighted blend. Suburb context is read once at startup from
`engine1/data/context.json`, which `engine1/build_context.py` generates from the
frontend's `suburbs.ts`, `councils.ts` and the ABS CSV.

## Storage

`server/for_engine1/store.py` defines `ReportStore` — five methods, nothing else in the
service knows how storage works:

```python
add_report(report) -> str        # persist, return the GM-#### reference
all_reports() -> list[dict]      # every report ever stored, oldest first
add_support(spot_id, client)     # -> False if this client already supported it
remove_support(spot_id, client)  # -> False if this client had not supported it
supports() -> dict[str, int]     # support count per spot id
```

`PostgresReportStore` is the only implementation. There is deliberately no
offline fallback: if the database is unreachable the request fails, so a
misconfigured deployment is visible instead of quietly serving stale data.

`seed_reports.json` holds the 59 reports the project started with. They were
derived once from the curated demo locations, then committed. Nothing in the
running service reads it — it is the data you load into a fresh database after
running `schema.sql`.

To swap in another database, implement the same five methods and change the one
line in `server/main.py` that constructs `STORE`. A report row is:

```
lat, lng, street, suburb, suburbKey, council, supports, at, reason
```

`at` must be `YYYY-MM-DDTHH:MM:SSZ` — `canonical_time()` in `server/main.py` normalises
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
