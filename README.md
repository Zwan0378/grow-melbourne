# Grow Melbourne

A web app that shows where Melbourne needs more street trees, and lets residents report a location.

Production: https://grow-melbourne.vercel.app

## Stack

- Frontend: React 19, TypeScript, Vite, Tailwind CSS, MapLibre GL
- Backend: FastAPI, Python 3.12
- Database: PostgreSQL
- Hosting: Vercel

## Structure

```
api/            Vercel entry point for the backend
engine/         Scoring engine and the scripts that generate the data files
server/         FastAPI app and the storage layer
src/
  components/   Shared UI
  data/         Open data, parsed at load
  hooks/        React hooks
  pages/        Home, Explore and Report
  types/        Shared TypeScript types
  utilities/    Map, API, PDF and animation helpers
schema.sql      Database tables
```

## Run locally

Backend:

```bash
pip install -r requirements.txt
uvicorn server.app:app --reload --port 8000
```

Frontend, in a second terminal:

```bash
npm install
echo "VITE_API_BASE=http://localhost:8000" > .env.local
npm run dev
```

Without `VITE_API_BASE` the site uses the sample data in `src/data/demoSpots.ts`.

## Environment variables

| Name | Side | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Backend | PostgreSQL connection string. Falls back to a local JSON file when unset. |
| `GM_ALLOWED_ORIGINS` | Backend | Comma-separated origins allowed by CORS. |
| `VITE_API_BASE` | Frontend, read at build time | Backend base URL. |

Secrets are set on the hosting platform. They are never committed.

## API

See `server/README.md`.

## Scoring

Each location scores 0-100: canopy gap 30, heat 25, disadvantage 20, density 15, demand 10. Only demand decays, over 60 days. See `engine/score_engine.py`.

## Database

Run `schema.sql` to create the tables.
