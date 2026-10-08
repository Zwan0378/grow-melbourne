# Grow Melbourne

A web app that shows where Melbourne needs more street trees, lets residents report a location, and helps them choose, plant and look after a native plant at home.

Production: https://grow-melbourne.com

## Stack

- Frontend: React 19, TypeScript, Vite, Tailwind CSS, MapLibre GL, three.js
- Backend: FastAPI, Python 3.12, PostgreSQL
- Hosting: Vercel (frontend and backend are separate projects)

## Structure

```
frontend/
  src/
    pages/      home, explore, report, councils, data, plant (Plant at home and My plants)
    components/ Shared UI
    data/       Open data and the plant guide, parsed at load
    library/    map/, search/, garden/ (three.js scenes), api, planted, calendar, weather, PDF
    hooks/      React hooks
    types/      Shared TypeScript types
  public/       Map styles (scripts/buildMapStyle.py), canopy files (backend/canopy), garden model, guide PDFs
  tests/        Node tests: node --test tests/*.test.cjs
backend/
  api/          Vercel entry point
  server/       HTTP layer: main.py (spots, reports, support) and store.py
  plants/       POST /api/plants: plant table, model client, checks, rate limits, cache
  scoring/      Scoring engine and the scripts that build its data
  councils/     Builds the Councils page lookup data
  canopy/       Builds the canopy files in frontend/public/canopy
  schema.sql    Database tables (idempotent for the plants part)
test/           pytest: reports and plants (test/plants needs its own Postgres, see backend/README.md)
```

The frontend holds the canonical open data; `backend/scoring/buildContext.py` turns it into `backend/scoring/data/context.json`, so the backend never reads frontend files at run time.

## Run locally

Backend, from `backend/`:

```bash
pip install -r requirements.txt
export DATABASE_URL=...
uvicorn server.main:app --reload --port 8000
```

Frontend, from `frontend/`:

```bash
npm install
echo "VITE_API_BASE=http://localhost:8000" > .env.local
npm run dev
```

There is no offline fallback: if the backend or database is unreachable, the pages that need data say so.

## Environment variables

| Name | Side | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Backend | PostgreSQL connection string. Required; the API will not start without it. |
| `GM_ALLOWED_ORIGINS` | Backend | Comma-separated CORS allow-list. Defaults to the local dev origins. |
| `PLANTS_LLM_API_KEY`, `PLANTS_LLM_PROVIDER`, `PLANTS_LLM_*` | Backend | Model for `POST /api/plants`. See `backend/README.md`. |
| `VITE_API_BASE` | Frontend, build time | Backend base URL. |

Secrets are set on the hosting platform, never committed.

## Regenerating data

```bash
python backend/scoring/buildContext.py    # after editing suburbs.ts or councils.ts
python backend/scoring/fetchAbsData.py    # re-downloads the ABS figures
```

## Scoring

Each location scores 0-100: canopy gap 30, heat 25, disadvantage 20, density 15, demand 10. Only demand decays, over 60 days. See `backend/scoring/scoreEngine.py`.

## API and database

Endpoints, storage and the plant recommendation service: `backend/README.md`. Create the tables with `backend/schema.sql`.
