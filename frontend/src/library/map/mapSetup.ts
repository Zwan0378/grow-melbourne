// Settings, score colours and markers shared by the Explore and Report maps.
import { addProtocol, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { Protocol } from 'pmtiles'

import type { LatLng, Spot } from '@/types'

// MapLibre builds its worker path at runtime, so the bundler cannot follow it.
// Import and register the worker by hand, or the map is a blank panel with no error.
setWorkerUrl(workerUrl)

// The style's building source is a single PMTiles file read by range requests.
addProtocol('pmtiles', new Protocol().tile)

// OpenFreeMap's liberty style in the site's palette; scripts/buildMapStyle.py makes it.
export const MAP_STYLE = `${import.meta.env.BASE_URL}map/mapStyle.json`
// Grey base for the Grey-to-Green mode, so only the heat map carries colour.
export const GREY_MAP_STYLE = `${import.meta.env.BASE_URL}map/mapStyleGrey.json`
export const MAP_ATTRIBUTION =
  '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> &copy; OpenMapTiles'

export const MELBOURNE_CENTRE: LatLng = { lat: -37.8136, lng: 144.9631 }

export const MELBOURNE_BOUNDS: [[number, number], [number, number]] = [
  [144.15, -38.6],
  [145.65, -37.45],
]
// True inside the box the map, the canopy image and the API all share.
export function withinMelbourne({ lat, lng }: LatLng): boolean {
  const [[west, south], [east, north]] = MELBOURNE_BOUNDS
  return lat >= south && lat <= north && lng >= west && lng <= east
}

export const MIN_ZOOM = 10
export const MAX_ZOOM = 19

// The 3D view: the map tilts by itself once zoomed past TILT_ZOOM, where buildings show.
export const TILT_PITCH = 47.5
export const TILT_ZOOM = 14

const DROP_SVG =
  '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>'

export function scoreColour(score: number): string {
  if (score >= 70) return 'var(--heat)'
  if (score >= 45) return 'var(--warn)'
  return 'var(--canopy)'
}

// Grey-to-Green grades 1-5 shown as three bands.
export function gradeLabel(grade: number): string {
  if (grade >= 4) return 'Green cover'
  if (grade === 3) return 'Moderate green cover'
  return 'Little green cover'
}

export function scoreInk(score: number): string {
  return score >= 70 || score < 45 ? 'var(--on-leaf)' : 'var(--ink)'
}

// A teardrop pin whose tip marks the spot, coloured by score, with a card on hover.
export function spotElement(spot: Spot, index: number): HTMLElement {
  const reports = `${spot.reports} ${spot.reports === 1 ? 'report' : 'reports'}`
  const wrap = document.createElement('button')
  wrap.type = 'button'
  wrap.className = 'gm-pin'
  wrap.style.setProperty('--tone', scoreColour(spot.score))
  wrap.style.setProperty('--tone-ink', scoreInk(spot.score))
  wrap.setAttribute('aria-label', `${reports} in ${spot.suburb}`)
  wrap.innerHTML = `
        <span class="gm-pin-drop" style="animation-delay:${index * 45}ms">
          <span class="gm-pin-pulse"></span>
          <span class="gm-pin-body">
            <svg viewBox="0 0 36 46" aria-hidden="true">
              <path d="M18 44.5C10.5 33.5 3.5 27.5 3.5 17.5a14.5 14.5 0 1 1 29 0c0 10-7 16-14.5 27Z"/>
            </svg>
            <span class="gm-pin-count">${spot.reports}</span>
          </span>
          <span class="gm-pin-card">${spot.suburb} · ${reports}</span>
        </span>`
  return wrap
}

export function dropElement(): HTMLElement {
  const wrap = document.createElement('div')
  wrap.className = 'gm-drop'
  wrap.innerHTML = `<span class="gm-drop-body">${DROP_SVG}</span>`
  return wrap
}
