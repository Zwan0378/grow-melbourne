# Grow Melbourne

A web app that shows where Melbourne needs more street trees, and lets residents report a location.

Production: https://grow-melbourne.com

## Stack

- Frontend: React 19, TypeScript, Vite, Tailwind CSS, MapLibre GL
- Backend: FastAPI, Python 3.12
- Database: PostgreSQL
- Hosting: Vercel

## Structure

```
frontend/       React app, deployed as its own Vercel project
  src/
    components/ Shared UI
    data/       Open data, parsed at load
    hooks/      React hooks
    pages/      Home, Explore, Report and Councils
    types/      Shared TypeScript types
    library/    map/ (setup, canopy layers and score), search/ (suburb, council, address), API, PDF, animation
  public/       Map styles (scripts/buildMapStyle.py) and the canopy files (backend/canopy)
backend/        FastAPI service, deployed as its own Vercel project
  api/          Vercel entry point
  server/       HTTP layer: main.py and store.py (reports, scores, support)
  scoring/      Scoring engine for reported locations and the scripts that generate its data
  councils/     Script that builds the Councils page lookup data
  canopy/       Scripts that build the Grey-to-Green canopy files in frontend/public/canopy
  schema.sql    Database tables
```

The frontend holds the canonical open data. `backend/scoring/buildContext.py`
turns it into `backend/scoring/data/context.json`, so the backend never reads
frontend files at run time.

## Run locally

Backend, from `backend/`:

```bash
pip install -r requirements.txt
export DATABASE_URL=...
uvicorn server.main:app --reload --port 8000
```

Frontend, from `frontend/` in a second terminal:

```bash
npm install
echo "VITE_API_BASE=http://localhost:8000" > .env.local
npm run dev
```

The frontend has no offline fallback. If the backend is unreachable the pages
that need data say so instead of showing stale figures.

## Environment variables

| Name | Side | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Backend | PostgreSQL connection string. Required: the API will not start without it. |
| `GM_ALLOWED_ORIGINS` | Backend | Comma-separated origins allowed by CORS. |
| `VITE_API_BASE` | Frontend, read at build time | Backend base URL. |

Secrets are set on the hosting platform. They are never committed.

## Regenerating the generated files

```bash
python backend/scoring/buildContext.py    # after editing suburbs.ts or councils.ts
python backend/scoring/fetchAbsData.py    # re-downloads the ABS figures
```

## API

See `backend/README.md`.

## Scoring

Each location scores 0-100: canopy gap 30, heat 25, disadvantage 20, density 15, demand 10. Only demand decays, over 60 days. See `backend/scoring/scoreEngine.py`.

## Database

Run `backend/schema.sql` to create the tables.
