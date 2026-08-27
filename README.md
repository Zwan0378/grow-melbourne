# Grow Melbourne

FIT5120 — S2 TP38 · Iteration 1

Melbourne canopy and heat. Vite + React 19 + TypeScript + Tailwind CSS 3 + Leaflet.

## Getting started

```bash
git clone https://github.com/FIT5120-S2-TP38/Grow-Melbourne.git
cd Grow-Melbourne
npm install
npm run dev
```

Open http://localhost:5173. `Ctrl + C` stops the server.

Run `npm install` again only when `package.json` changes. Node.js 20 or newer.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type-check and build into `dist/` |
| `npm run preview` | Preview the production build |
| `npm run lint` | Run oxlint |

## Routes

Hash routing, so the build runs on any static host.

| Route | Page |
| --- | --- |
| `#/` | Suburb search, canopy figures, community canopy goal |
| `#/explore` | Map of planting events and resident requests |
| `#/report` | Three step form for reporting a location |
| `#/login` `#/register` `#/forgot` | Account screens, nothing is stored |

## Project structure

```
src/
├── components/     auth/ layout/ ui/
├── data/           councils, suburbs, map items, form options
├── hooks/          useHashRoute, useReveal, useCountUp, useDarkNavInk
├── pages/          home/ explore/ report/ account/
├── types/          shared domain types
├── utilities/      suburb search, Leaflet helpers, motion helpers
├── App.tsx         router
├── main.tsx        entry point
└── index.css       design tokens, Tailwind layers, animations
```

`@` is an alias for `src`. Colours come from the CSS variables in `index.css`
(`var(--leaf)`), never hard coded in a component.

## Data

Tree canopy is measured: Victorian Government, Melbourne Urban Vegetation Cover,
2018 capture. Heat exposure and footpath shade are derived placeholders and are
labelled `SAMPLE` on the page. Do not relabel a sample figure as measured.

## Team workflow

- Keep `main` working. Branch per feature: `feature/<short-description>`.
- Commit messages in the imperative mood: `add hero section`, `fix nav overflow`.
- Open a Pull Request into `main` with at least one reviewer.
- `node_modules/` and `dist/` are gitignored. Never commit them.
