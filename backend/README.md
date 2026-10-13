# Grow Melbourne API

FastAPI service behind `frontend/src/library/api.ts`, the only place the frontend talks to it. Grey-to-Green does not go through the API: its canopy data is a static file under `frontend/public/canopy` built by `canopy/`, and address search goes from the browser to Photon.

## Run

From this directory:

```bash
pip install -r requirements.txt
export DATABASE_URL=...
uvicorn server.main:app --reload --port 8000
```

`DATABASE_URL` is required: the service refuses to start without it, and a connection failure is an error, never stale data. `GM_ALLOWED_ORIGINS` is the CORS allow-list (comma separated); it defaults to the local dev origins, so deployment must set the real site.

## Endpoints

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/api/spots` | — | `Spot[]` |
| POST | `/api/reports` | `ReportDraft` | `{ reference }` |
| POST | `/api/spots/{id}/support` | — | `{ supports, alreadyCounted }` |
| DELETE | `/api/spots/{id}/support` | — | `{ supports }` |
| POST | `/api/plants` | see below | `PlantCard[]` |

Shapes are the TypeScript interfaces in `frontend/src/types/index.ts`.

- Spot ids are the score engine's grid cells (`cell_<x>_<y>`), so a location keeps its id as reports arrive and expire; any other form is a 404 before the database is touched. There is no per-spot GET: `/api/spots` returns every field the detail panel and the petition PDF use.
- `ReportDraft` carries the point, the reason, the suburb key and the street the browser looked up (`null` when the address service had nothing). The report's time is the server's clock.
- The support endpoints need an `X-Client-Id` header, a random id the browser keeps in local storage (`clientId()` in `api.ts`); without it the request is a 422.
- Every request rebuilds the spots from the reports of the last 60 days: decay, 150 m grid clustering, percentile ranking against all Melbourne suburbs, then the weighted blend. Suburb context is read once at startup from `scoring/data/context.json` (built by `scoring/buildContext.py`).

## Storage

`server/store.py` defines `ReportStore`; nothing else in the service knows how storage works:

```python
add_report(report) -> str                       # persist, return the GM-#### reference
snapshot(days) -> (reports, counts)             # reports of the last `days` days, oldest first, and support counts per spot id
add_support(spot_id, client) -> (bool, int)     # False if this client already supported it; the count after
remove_support(spot_id, client) -> (bool, int)  # False if this client had not supported it; the count after
```

`PostgresReportStore` is the only implementation (five-second connect timeout, no fallback). To swap databases, implement the same four methods and change the one line in `server/main.py` that constructs `STORE`. A report row is `lat, lng, street, suburb, suburbKey, council, supports, at, reason`, with `at` as `YYYY-MM-DDTHH:MM:SSZ` set by the server.

`scoring/data/seedReports.json` holds the 59 reports the project started with; load it into a fresh database with `scoring/loadSeedReports.py` after `schema.sql`. `scoring/fillStreets.py` backfills streets for rows saved without one.

## Privacy

No account, name, email or phone is collected. For the support count the browser sends a random id it made itself; the server stores a salted SHA-256 of it (32 characters) and uses it only to detect a repeat click and to let the same person withdraw a support. It is not attached to reports.

## Plant at home: `POST /api/plants`

Frontend field names are fixed.

```
POST /api/plants
{ "space": "bed|plot|pots", "nearServiceLines": bool, "underPowerLines": bool, "description": "10–500 chars" }
→ 200 [ {id, commonName, scientificName, matureSize, lightAndSoil, wildlife, reason, plantingWindow, source, sourceUrl}, … ]
```

Errors, all `{"detail": "..."}`: `422` bad input · `429` per-client limit (`Retry-After: 60`) · `503` site daily cap or model unavailable · `502` model output unusable after one retry · `500` anything else. An empty candidate list returns `200 []` without calling the model.

| Path | Purpose |
|---|---|
| `plants/data/plants.json` | The plant table (86 plants) from the reviewed data package (2026-10-03) |
| `plants/router.py`, `service.py` | Endpoint and the flow: filter by the table flags, ask the model, check, cache |
| `plants/llm.py` | Anthropic / OpenAI-compatible client (httpx) |
| `plants/validate.py`, `reasons.py` | Output checks; reasons come from the catalogue, never from model prose |
| `plants/store.py` | Rate limits, daily cap, request log, 24 h cache, all in Postgres (`plant_requests`, `plant_cache` at the end of `schema.sql`) |
| `plants/estimateCost.py`, `liveCheck.py` | Worst-case spend; the acceptance cases against a running API with a real model |
| `../test/plants/` | 90 tests incl. the 15 acceptance cases |

### Environment variables

Set on Vercel, never in the repo.

| Variable | Default | Meaning |
|---|---|---|
| `PLANTS_LLM_API_KEY` | required | Model key; falls back to `ANTHROPIC_API_KEY` / `GROQ_API_KEY` / `DEEPSEEK_API_KEY` / `OPENAI_API_KEY` by provider. Without it the endpoint answers 503 |
| `PLANTS_LLM_PROVIDER` | `anthropic` | `anthropic`, `groq`, `deepseek` or `openai` |
| `PLANTS_LLM_MODEL` | `claude-haiku-4-5` (anthropic), `openai/gpt-oss-20b` (groq), `deepseek-flash` (deepseek) | Set a model id your account can call |
| `PLANTS_LLM_TEMPERATURE` | `0.25` | `none` omits the parameter |
| `PLANTS_LLM_MAX_TOKENS` | `400` (`800` for Groq gpt-oss, which spends part on hidden reasoning) | Output cap |
| `PLANTS_LLM_BASE_URL` | provider's URL | Chat-completions URL of any OpenAI-compatible host |
| `PLANTS_LLM_REASONING_EFFORT` | `low` for Groq gpt-oss, else unset | `low` / `medium` / `high`; `none` omits it. Models without it reject the call |
| `PLANTS_LLM_JSON_MODE` | `json_schema`; `json_object` for DeepSeek and Groq models without strict support | `json_object` only guarantees valid JSON; the code-side checks decide what is accepted |
| `PLANTS_MODEL_TIMEOUT_S` | `8` | Per model call |
| `PLANTS_REQUEST_BUDGET_S` | `9` | Whole request incl. retry; a retry only starts if ≥ 2 s remain |
| `PLANTS_RATE_PER_MINUTE` / `PLANTS_RATE_PER_DAY` | `10` / `60` | Per client (hashed IP), rolling |
| `PLANTS_DAILY_CAP` | `1000` | Site-wide real model calls per Melbourne calendar day; cache hits and empty answers are free |
| `PLANTS_CACHE_ENABLED` / `PLANTS_CACHE_TTL_HOURS` | `true` / `24` | Caches answers, never descriptions |
| `PLANTS_HASH_SALT` | `grow-melbourne-plants` | Salt for the IP hash; change it in production |
| `PLANTS_COMPACT_CANDIDATES` | `true` for Groq | Sends candidates as arrays instead of objects: same facts, about 20–25% fewer tokens |

### Things to know

- `vercel.json` sets `maxDuration: 30` (above the 9 s budget) and ships `plants/` with the function. Keep `maxDuration` above the budget.
- Client IP: `x-vercel-forwarded-for`, then the first `x-forwarded-for` entry, then the socket; only a hash is stored.
- Privacy: the description goes to the model provider and nowhere else, not the database, not the logs (tests check this). The cache key is a hash of it. Check the provider's data terms before using real resident text.
- The safety filter is code over the table flags; the model never sees plants the filter removed. The flags are a preliminary screen, not an approval.
- Request outcomes in `plant_requests.outcome`: `ok, empty, model_error, invalid_output, rate_limited, pending, error`.

### Groq free tier

```
PLANTS_LLM_PROVIDER=groq
PLANTS_LLM_API_KEY=<Groq key>
PLANTS_LLM_MODEL=openai/gpt-oss-20b
```

Groq limits tokens per minute, not only requests. A `bed` request with no safety ticks is about 11,200 input tokens (8,700 compact), which exceeds the 8,000 tokens/min listed for some free models, so it is refused even when nothing else runs; `plot` (≈ 6,800) and `pots` (≈ 3,800) fit once a minute. Check the console's limits page for your model, keep the cache on, and use the paid plan for a demo.

### Cost

Estimated, not measured (3.5 characters per token). Worst case per request is one retry, two calls: ≈ 22,400 in + 800 out; per day at the 1,000 cap: ≈ 22.4 M in + 0.8 M out. Run `python -m plants.estimateCost --in-price <USD per M> --out-price <USD per M>` with your provider's prices; once there is traffic, use the real `tokens_in` / `tokens_out` columns of `plant_requests`.

### Tests

```
pip install -r requirements-dev.txt
createdb grow_melbourne_test
TEST_DATABASE_URL=postgresql://postgres:postgres@localhost:5432/grow_melbourne_test pytest ../test/plants -q
```

They use a real Postgres and a scripted fake model. Real-model behaviour (prompt-injection resistance, English-only reasons, p95 < 6 s) is checked with `plants/liveCheck.py` against a running API with a key.
