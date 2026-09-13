// Settings, score colours and markers shared by the Explore and Report maps.
import { setWorkerUrl } from 'maplibre-gl'
import type { LngLatBoundsLike } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'

import type { LatLng, Spot } from '@/types'

// MapLibre builds its worker path at runtime, so the bundler cannot follow it.
// Import and register the worker by hand, or the map is a blank panel with no error.
setWorkerUrl(workerUrl)

export const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty'
// Grey base for the Grey-to-Green mode, so only the graded streets carry colour.
export const GREY_MAP_STYLE = 'https://tiles.openfreemap.org/styles/positron'
export const MAP_ATTRIBUTION =
  '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> &copy; OpenMapTiles'

export const MELBOURNE_CENTRE: LatLng = { lat: -37.8136, lng: 144.9631 }

export const MELBOURNE_BOUNDS: LngLatBoundsLike = [
  [144.15, -38.6],
  [145.65, -37.45],
]
export const MIN_ZOOM = 10
export const MAX_ZOOM = 19

const DROP_SVG =
  '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>'

export function scoreColour(score: number): string {
  if (score >= 70) return 'var(--heat)'
  if (score >= 45) return 'var(--warn)'
  return 'var(--canopy)'
}

// Grey-to-Green grades 1-5 shown as three bands.
export function gradeColour(grade: number): string {
  if (grade >= 4) return '#2f9e5b'
  if (grade === 3) return '#e6b400'
  return '#d9432f'
}

export function gradeLabel(grade: number): string {
  if (grade >= 4) return 'Green cover'
  if (grade === 3) return 'Moderate green cover'
  return 'Little green cover'
}

export function scoreInk(score: number): string {
  return score >= 70 || score < 45 ? 'var(--on-leaf)' : 'var(--ink)'
}

export function spotElement(spot: Spot, index: number): HTMLElement {
  const wrap = document.createElement('button')
  wrap.type = 'button'
  wrap.className = 'gm-pin'
  wrap.style.setProperty('--tone', scoreColour(spot.score))
  wrap.style.setProperty('--tone-ink', scoreInk(spot.score))
  wrap.title = `${spot.reports} reports · ${spot.suburb}`
  wrap.innerHTML = `
        <span class="gm-pin-drop" style="animation-delay:${index * 45}ms">
          <span class="gm-pin-pulse"></span>
          <span class="gm-pin-body">
            <span class="gm-pin-count">${spot.reports}</span>
          </span>
        </span>`
  return wrap
}

export function dropElement(): HTMLElement {
  const wrap = document.createElement('div')
  wrap.className = 'gm-drop'
  wrap.innerHTML = `<span class="gm-drop-body">${DROP_SVG}</span>`
  return wrap
}
