import { addProtocol, setWorkerUrl, type MapLibreMap } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { Protocol } from 'pmtiles'

import type { LatLng, Spot } from '@/types'

setWorkerUrl(workerUrl)

addProtocol('pmtiles', new Protocol().tile)

export const MAP_STYLE = `${import.meta.env.BASE_URL}map/mapStyle.json`
export const GREY_MAP_STYLE = `${import.meta.env.BASE_URL}map/mapStyleGrey.json`
export const MAP_ATTRIBUTION =
  '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> &copy; OpenMapTiles'

export const MELBOURNE_CENTRE: LatLng = { lat: -37.8136, lng: 144.9631 }

export const MELBOURNE_BOUNDS: [[number, number], [number, number]] = [
  [144.15, -38.6],
  [145.65, -37.45],
]
export function withinMelbourne({ lat, lng }: LatLng): boolean {
  const [[west, south], [east, north]] = MELBOURNE_BOUNDS
  return lat >= south && lat <= north && lng >= west && lng <= east
}

export const MIN_ZOOM = 10
export const MAX_ZOOM = 19

export const TILT_PITCH = 47.5
export const TILT_ZOOM = 14

interface CameraView {
  center: [number, number]
  zoom: number
  bearing: number
  pitch: number
}

export function cameraOf(map: MapLibreMap): CameraView {
  const { lng, lat } = map.getCenter()
  return { center: [lng, lat], zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() }
}

const DROP_SVG =
  '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>'

export function scoreColour(score: number): string {
  if (score >= 70) return 'var(--score-high)'
  if (score >= 45) return 'var(--score-mid)'
  return 'var(--score-low)'
}

export function gradeLabel(grade: number): string {
  if (grade >= 4) return 'Green cover'
  if (grade === 3) return 'Moderate green cover'
  return 'Little green cover'
}

export function spotElement(spot: Spot, index: number): HTMLElement {
  const reports = `${spot.reports} ${spot.reports === 1 ? 'report' : 'reports'}`
  const wrap = document.createElement('button')
  wrap.type = 'button'
  wrap.className = 'gm-pin'
  wrap.style.setProperty('--tone', scoreColour(spot.score))
  wrap.setAttribute('aria-label', `${reports} in ${spot.suburb}`)
  wrap.innerHTML = `
        <span class="gm-pin-dot" style="animation-delay:${Math.min(index, 10) * 35}ms">${spot.reports}</span>
        <span class="gm-pin-card">${spot.suburb} · ${reports}</span>`
  return wrap
}

const FACE_PATHS = '<path d="M11 12.4v.6"/><path d="M19 12.4v.6"/><path d="M10.2 18a5.8 5.8 0 0 0 9.6 0"/>'

const FACE_SVG = `<svg viewBox="0 0 30 30" aria-hidden="true"><g class="halo">${FACE_PATHS}</g><g class="ink">${FACE_PATHS}</g></svg>`

const PICK_PATH = 'M14 35C14 35 2 21.5 2 13.2A12 12 0 0 1 26 13.2C26 21.5 14 35 14 35Z'

function pickSvg(name: string, inner = ''): string {
  return `<svg class="${name}" width="28" height="36" viewBox="0 0 28 36" aria-hidden="true"><path d="${PICK_PATH}"/>${inner}</svg>`
}

export function pickElement(): HTMLElement {
  const wrap = document.createElement('div')
  wrap.className = 'gm-pick'
  wrap.innerHTML = `
        ${pickSvg('gm-pick-glow')}
        ${pickSvg('gm-pick-drop', '<circle cx="14" cy="13" r="4.6"/>')}
        <span class="gm-pick-face">${FACE_SVG}</span>`
  return wrap
}

export function dropElement(): HTMLElement {
  const wrap = document.createElement('div')
  wrap.className = 'gm-drop'
  wrap.innerHTML = `<span class="gm-drop-body">${DROP_SVG}</span>`
  return wrap
}
