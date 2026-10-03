# Grow Melbourne API

Wraps `engine/score_engine.py` in the nine endpoints the frontend calls.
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
| POST | `/api/plants` | `{ space, nearServiceLines, underPowerLines, description }` | `PlantCard[]` — see [Plant at home](#plant-at-home--post-apiplants) |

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
data, not computed per request. `server/grey_to_green.py` just reads whatever
is under `engine/data/grey_to_green/` (one `<area>.geojson` per pilot area plus
a `manifest.json` index) and returns it. New data comes from re-running
`engine/build_grey_to_green.py`, which writes both the `.geojson` and updates
`manifest.json` -- there is nothing else to wire up server-side. Call
`/api/grey-to-green/areas` first: it returns each covered area's `bbox` and
stats without downloading the full dataset, so the frontend can tell whether
a searched address falls inside a pilot area or should fall back to the
suburb-level `canopy` figure already in each spot's `context`
(`neighborhood_green_rate()` in `engine/grey_to_green.py` returns `None` for
points outside every covered bbox -- that `None` is this fallback's trigger).
`/api/grey-to-green/{area}` 404s for an area not in that list. **Because
Vercel's serverless functions only see what's committed, the `.geojson` files
and `manifest.json` under `engine/data/grey_to_green/` are data the API
depends on at runtime, not build output -- they are intentionally not
gitignored, unlike `engine/phase0_data/`.**

`/api/grey-to-green/neighborhood?lat=&lng=` is the address-level score (Epic 4
DoD, US1): what the frontend calls right after `/api/geocode` resolves a
searched address, to get that address's own Grey-to-Green score rather than
the whole area's street layer. It returns `null` (not a 404) when the point
isn't covered by any pilot area yet -- same fallback-to-suburb-canopy signal
as above, just checked server-side against the manifest's `bbox`es instead of
requiring the frontend to do that check itself first. Still no per-request
Vicmap/OSM fetch: it re-derives the score from the already-exported
per-street GeoJSON (`engine.grey_to_green.neighborhood_score_from_geojson`) --
a coordinate reprojection and a weighted average over numbers that are
already sitting on disk.

`/api/grey-to-green/{area}/green-layers` is the canopy/park polygon layer for
one area -- a unioned tree-crown shape and a unioned park/grass shape (each
its own `Feature`, `properties.layer` is `"canopy"` or `"park"`; either or
both can be missing from a bbox with nothing to show), so the frontend can
render canopy/park extent as actual shapes rather than only implying it
through a street's colour grade. Written by `build_grey_to_green.py`
alongside the main `.geojson` (`engine.grey_to_green.export_green_layers`).
Existing pilot areas built before this existed don't have one yet -- re-run
`build_grey_to_green.py` for them to backfill it; there's no cheap patch like
`update_manifest()`'s backfill, since the raw tree/park geometry behind this
layer isn't persisted anywhere else once the pipeline run finishes.

`GM_ALLOWED_ORIGINS` sets the CORS allow-list, comma separated. It defaults to
the two local dev origins, so deploying means setting it to the real site.

Every request rebuilds the spots from the stored reports: decay, 150 m grid
clustering, percentile ranking against all 503 Melbourne suburbs, then the
weighted blend. Suburb context is read once at startup from
`engine/data/context.json`, which `engine/build_context.py` generates from the
frontend's `suburbs.ts`, `councils.ts` and the ABS CSV.

## Storage

`server/store.py` defines `ReportStore` — five methods, nothing else in the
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

## Plant at home — `POST /api/plants`

Spec: `Describe-your-spot-AI.md`. Frontend-facing status: `plants/FRONTEND_STATUS.md`. Frontend field names are fixed; do not rename them.

```
POST /api/plants
{ "space": "bed|plot|pots", "nearServiceLines": bool, "underPowerLines": bool, "description": "10–500 chars" }
→ 200 [ {id, commonName, scientificName, matureSize, lightAndSoil, wildlife, reason, plantingWindow, source, sourceUrl}, … ]
```

Errors, all `{"detail": "..."}`: `422` bad input · `429` per-IP limit (`Retry-After: 60`) · `503` site daily cap or model
unavailable · `502` model output unusable after one retry · `500` anything else.
An empty candidate list returns `200 []` without calling the model.

### Layout

| Path | Purpose |
|---|---|
| `plants/plants.json` | The plant table (86 plants), copied from the reviewed data package (2026-10-03); see `plants/PLANTS_TABLE.md`. |
| `plants/router.py`, `service.py` | Endpoint and the 6-step flow |
| `plants/llm.py` | Anthropic / OpenAI client (httpx) |
| `plants/validate.py` | Output checks (never trust the model) |
| `plants/store.py` | Rate limits, daily cap, request log, 24 h cache (all in Postgres) |
| `schema.sql` (end of file) | `plant_requests`, `plant_cache`. already appended at the end of this directory's `schema.sql`; that part is idempotent (`IF NOT EXISTS`), so run it on an existing database without touching the older tables |
| `plants/estimate_cost.py` | Worst-case tokens / spend |
| `tests/` | 90 tests incl. all 15 acceptance cases |

`server/main.py` includes the router. The new runtime dependencies are `httpx` and `jsonschema` (`requirements.txt`). The tests need a Postgres of their own (`TEST_DATABASE_URL`); they never touch `DATABASE_URL`.

### Environment variables (set in Vercel → Settings → Environment Variables, never in the repo or frontend)

| Variable | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | – (required) | Postgres, same as the rest of the API |
| `PLANTS_LLM_API_KEY` | – (required) | Model key. Falls back to `ANTHROPIC_API_KEY` / `GROQ_API_KEY` / `OPENAI_API_KEY` by provider. Without it the endpoint answers 503 |
| `PLANTS_LLM_PROVIDER` | `anthropic` | `anthropic`, `groq` or `openai` |
| `PLANTS_LLM_MODEL` | `claude-haiku-4-5` (anthropic), `openai/gpt-oss-20b` (groq) | **Unverified defaults** — set a model id your account can call (a small/fast one) |
| `PLANTS_LLM_TEMPERATURE` | `0.25` | 0.2–0.3 per spec; `none` omits the parameter (needed by some models) |
| `PLANTS_LLM_MAX_TOKENS` | `400` (`800` for Groq gpt-oss) | Output cap. gpt-oss models spend part of it on hidden reasoning, hence the larger default |
| `PLANTS_LLM_BASE_URL` | Groq URL for `groq`; OpenAI's for `openai` | Chat-completions URL of any OpenAI-compatible host (OpenAI client only) |
| `PLANTS_LLM_REASONING_EFFORT` | `low` for Groq gpt-oss, otherwise unset | `low` / `medium` / `high`; `none` omits it. Sending it to a model that does not support it makes the provider reject the call |
| `PLANTS_LLM_JSON_MODE` | `json_schema` (strict); `json_object` for Groq models without strict support | `json_object` only guarantees valid JSON, so the expected shape is added to the prompt and the code-side checks decide what is accepted |
| `PLANTS_MODEL_TIMEOUT_S` | `8` | Per model call |
| `PLANTS_REQUEST_BUDGET_S` | `9` | Whole request incl. retry; a retry only starts if ≥ 2 s remain |
| `PLANTS_RATE_PER_MINUTE` | `10` | Per client (hashed IP) |
| `PLANTS_RATE_PER_DAY` | `60` | Per client, rolling 24 h |
| `PLANTS_DAILY_CAP` | `1000` | Site-wide real model calls per Melbourne calendar day |
| `PLANTS_CACHE_ENABLED` | `true` | Cache **answers** (not descriptions) |
| `PLANTS_CACHE_TTL_HOURS` | `24` | |
| `PLANTS_HASH_SALT` | `grow-melbourne-plants` | Salt for the IP hash. Change it in production |
| `PLANTS_COMPACT_CANDIDATES` | `true` for Groq, `false` otherwise | `true` sends candidates as one array per plant (no `scientificName`) instead of one object per plant. Same facts and notes, about 20–25% fewer tokens. For providers with a small tokens-per-minute limit |

### Things to know

- **Vercel time limit.** `vercel.json` already sets `maxDuration: 30`, longer than the 9 s request budget, so the API can answer 503/502 itself. `includeFiles` now also ships `plants/` (the plant table is read at startup). If you lower `maxDuration`, keep it above the budget.
- **Client IP** comes from `x-vercel-forwarded-for`, then the first `x-forwarded-for` entry, then the socket. Only a SHA-256 hash is stored.
- **Privacy.** The description is sent to the model provider and nowhere else: not in the DB, not in logs (tests check this, including the cache path). The cache key is a hash of the description; the cache stores the answer cards. Logs carry only a hash prefix, description length, candidate count, outcome, time and tokens.
- **Outcomes** in `plant_requests.outcome`: `ok, empty, model_error, invalid_output, rate_limited` plus `pending` (in flight) and `error` (unexpected failure).
- **Cap semantics.** Only requests that really call the model count toward the daily cap; cache hits and empty-candidate answers are free.
- **Safety filter** is code over the table flags only. The model never sees plants the filter removed. The flags are a preliminary screen, not an approval — see `plants/PLANTS_TABLE.md`.

### Using Groq (free tier)

```
PLANTS_LLM_PROVIDER=groq
PLANTS_LLM_API_KEY=<your Groq key>            # or GROQ_API_KEY
PLANTS_LLM_MODEL=openai/gpt-oss-20b           # default; strict JSON schema is supported by gpt-oss-20b/120b and qwen/qwen3.8-27b
```

Groq's free plan limits **tokens per minute and per day, not only requests**. A third-party summary of Groq's sample limits
for gpt-oss-120b lists 30 requests/min, 1,000 requests/day, **8,000 tokens/min and 200,000 tokens/day** (per organisation;
the console's limits page is authoritative, and gpt-oss-20b may differ). One `bed` request with no safety ticks is about
11,200 input tokens with the 86-plant table (about 8,700 with `PLANTS_COMPACT_CANDIDATES=true`; see Cost below), which is
**more than a whole minute's allowance at 8,000 tokens/min, so a `bed` request with no ticks will be refused on that plan**
even when nothing else is running. `plot` is about 6,800 (5,400 compact) and `pots` about 3,800 (3,100 compact), which fit
once per minute. Pick a Groq model whose limits page shows a higher tokens-per-minute figure, or use the paid plan, before a demo. Over a limit Groq answers 429,
which this API reports as `503` (no results). For a class demo: keep the cache on (identical requests are free), check the
limits page for your account and model, and lower `PLANTS_RATE_PER_DAY` / raise it only to match. The Developer plan lifts the limits.

Also check Groq's current data terms before using real resident text; the front-end promises the description is only used for this recommendation.

### Cost

Estimated, **not measured** (no real model has been called yet). Input is estimated at 3.5 characters per token.

| | Tokens |
|---|---|
| System prompt + 86 candidates + schema + 500-char description (worst case, `bed`) | ≈ 11,200 in (≈ 8,700 compact) |
| `plot` (47 candidates) / `pots` (25 candidates) | ≈ 6,800 / ≈ 3,800 in (≈ 5,400 / ≈ 3,100 compact) |
| Output | ≤ 400 (typically ~150) |
| Worst case per request (one retry = 2 calls) | ≈ 22,400 in + 800 out |
| Worst case per day (1,000 requests × 2 calls) | ≈ 22.4 M in + 0.8 M out |

Max daily spend = `1000 × 2 × (11,200 × price_in + 400 × price_out)`. Run
`python -m plants.estimate_cost --in-price <USD per M> --out-price <USD per M>` with your provider's current prices
(none are hard-coded here). Once there is traffic, replace the estimate with the real `tokens_in/tokens_out`
columns of `plant_requests` (query in the script's docstring). Cache hits cost nothing.

### Run

```
pip install -r requirements-dev.txt
createdb grow_melbourne_test
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/grow_melbourne_test pytest tests -q
```

Tests use a real Postgres and a **scripted fake model** (and `httpx.MockTransport` for the provider clients).
Real-model behaviour — prompt-injection resistance, English-only reasons, p95 < 6 s — must be checked once with a key (case 13 especially).
