import {
  addProtocol,
  LngLat,
  setWorkerUrl,
  type FitBoundsOptions,
  type FlyToOptions,
  type LngLatBoundsLike,
  type LngLatLike,
  type MapLibreMap,
  type VectorTileSource,
} from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { FetchSource, findTile, PMTiles, Protocol, zxyToTileId, type RangeResponse, type Source } from 'pmtiles'

import type { LatLng, Spot } from '@/types'

setWorkerUrl(workerUrl)

const CACHED_RANGES = 96

// keeps every byte range read from an archive, so a tile fetched once serves every map and every later view
class CachedSource implements Source {
  private inner: FetchSource
  private ranges = new Map<string, Promise<RangeResponse>>()

  constructor(url: string) {
    this.inner = new FetchSource(url)
  }

  getKey() {
    return this.inner.getKey()
  }

  has(offset: number, length: number) {
    return this.ranges.has(`${offset}:${length}`)
  }

  // a cancelled request keeps downloading, so the range is ready when the view comes back
  getBytes(offset: number, length: number, _signal?: AbortSignal, etag?: string) {
    const key = `${offset}:${length}`
    let range = this.ranges.get(key)
    if (!range) {
      range = this.inner.getBytes(offset, length, undefined, etag)
      range.catch(() => this.ranges.delete(key))
      this.ranges.set(key, range)
      if (this.ranges.size > CACHED_RANGES) {
        const [oldest] = this.ranges.keys()
        this.ranges.delete(oldest)
      }
    }
    return range
  }
}

const PMTILES = new Protocol()
const ARCHIVE_URL = /^pmtiles:\/\/(.+?\.pmtiles)/

function archiveFor(url: string): PMTiles {
  let archive = PMTILES.get(url)
  if (!archive) {
    archive = new PMTiles(new CachedSource(url))
    PMTILES.add(archive)
  }
  return archive
}

addProtocol('pmtiles', (params, abort) => {
  archiveFor(ARCHIVE_URL.exec(params.url)![1])
  return PMTILES.tile(params, abort)
})

function archiveOf(map: MapLibreMap): PMTiles {
  return archiveFor(ARCHIVE_URL.exec((map.getSource('overture') as VectorTileSource).url)![1])
}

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

// the archive's last level, so these tiles serve every closer zoom as well
const BUILDING_ZOOM = 14
const PREFETCH_LIMIT = 24
// open water beside the city: shares the city's directory pages
const WARM_POINT: LatLng = { lat: -37.88, lng: 144.93 }
const WARM_ZOOMS = [13, 14]
const warmed = new WeakSet<PMTiles>()

function tileAt({ lat, lng }: LatLng, zoom: number): [number, number] {
  const n = 2 ** zoom
  const rad = (lat * Math.PI) / 180
  const x = Math.floor(((lng + 180) / 360) * n)
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n)
  return [x, y]
}

// where one tile's bytes sit in the archive, found through its directory pages
async function rangeOf(archive: PMTiles, zoom: number, x: number, y: number): Promise<[number, number] | null> {
  const header = await archive.getHeader()
  const id = zxyToTileId(zoom, x, y)
  let offset = header.rootDirectoryOffset
  let length = header.rootDirectoryLength
  for (let depth = 0; depth < 4; depth++) {
    const entry = findTile(await archive.cache.getDirectory(archive.source, offset, length, header), id)
    if (!entry) return null
    if (entry.runLength > 0) return [header.tileDataOffset + entry.offset, entry.length]
    offset = header.leafDirectoryOffset + entry.offset
    length = entry.length
  }
  return null
}

async function prefetchTile(archive: PMTiles, x: number, y: number) {
  const range = await rangeOf(archive, BUILDING_ZOOM, x, y)
  const source = archive.source as CachedSource
  if (!range || source.has(range[0], range[1])) return
  const { etag } = await archive.getHeader()
  await source.getBytes(range[0], range[1], undefined, etag)
}

// downloads the building tiles that the view at that camera will need, nearest first
function prefetchBuildings(map: MapLibreMap, center: LngLatLike, zoom: number) {
  if (zoom < BUILDING_ZOOM - 1) return
  const archive = archiveOf(map)
  const { lng, lat } = LngLat.convert(center)
  const [cx, cy] = tileAt({ lat, lng }, BUILDING_ZOOM)
  const pixels = 512 * 2 ** (zoom - BUILDING_ZOOM)
  const canvas = map.getCanvas()
  const sx = Math.ceil(canvas.clientWidth / pixels / 2)
  const sy = Math.ceil(canvas.clientHeight / pixels / 2) + 1
  const tiles: [number, number][] = []
  for (let x = cx - sx; x <= cx + sx; x++) for (let y = cy - sy; y <= cy + sy; y++) tiles.push([x, y])
  tiles.sort((a, b) => (a[0] - cx) ** 2 + (a[1] - cy) ** 2 - (b[0] - cx) ** 2 - (b[1] - cy) ** 2)
  tiles.slice(0, PREFETCH_LIMIT).forEach(([x, y]) => prefetchTile(archive, x, y).catch(() => {}))
}

// building tiles come from a slow remote archive: ask half a level early, keep what arrives, fetch ahead of the view
export function prepareBuildings(map: MapLibreMap) {
  map.once('style.load', () => {
    const source = map.getSource('overture')!
    source.roundZoom = true
    // zoom 14 is the archive's last level; keep those tiles instead of reloading them at every level above
    source.reparseOverscaled = false
  })
  map.once('idle', () => {
    const archive = archiveOf(map)
    if (warmed.has(archive)) return
    warmed.add(archive)
    for (const zoom of WARM_ZOOMS) {
      const [x, y] = tileAt(WARM_POINT, zoom)
      rangeOf(archive, zoom, x, y).catch(() => {})
    }
  })
  map.on('moveend', () => {
    const zoom = map.getZoom()
    if (zoom < BUILDING_ZOOM) prefetchBuildings(map, map.getCenter(), zoom)
  })
}

// the destination's buildings download while the camera is on its way
export function flyTo(map: MapLibreMap, options: FlyToOptions) {
  if (options.center && options.zoom !== undefined) prefetchBuildings(map, options.center, options.zoom)
  map.flyTo(options)
}

export function fitBounds(map: MapLibreMap, bounds: LngLatBoundsLike, options: FitBoundsOptions) {
  const camera = map.cameraForBounds(bounds, options)
  if (camera?.center && camera.zoom !== undefined) prefetchBuildings(map, camera.center, camera.zoom)
  map.fitBounds(bounds, options)
}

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
