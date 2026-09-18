import type { FilterSpecification, GeoJSONSource, MapLibreMap } from 'maplibre-gl'
import type { Feature, FeatureCollection, Polygon, Position } from 'geojson'

import { prefersReducedMotion } from '@/library/animation'
import { MELBOURNE_BOUNDS } from '@/library/map/mapSetup'
import type { CanopyBlocks } from '@/types'

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }

const HEAT_IMAGE = `${import.meta.env.BASE_URL}canopy/canopyHeat.png`
const HEAT_OPACITY = 150 / 255

const RING = '#2a7047'
const RING_GLOW = '#3e9a63'
const FOCUS_MS = 700
const FLASH_MS = 520
const PULSE_MS = 1000
const PULSE_TIMES = 3

const WALL_M = 3.5
const WALL_H = 12
const METRE_LAT = 111320

export const CANOPY_STOPS: [number, string][] = [
  [0, '#c8180c'],
  [15, '#e6b400'],
  [35, '#178f3f'],
]

function circle(lat: number, lng: number, radiusM: number): Feature<Polygon> {
  const points = 64
  const dLat = radiusM / 111320
  const dLng = radiusM / (111320 * Math.cos((lat * Math.PI) / 180))
  const ring = Array.from({ length: points + 1 }, (_, i) => {
    const angle = (i / points) * Math.PI * 2
    return [lng + dLng * Math.cos(angle), lat + dLat * Math.sin(angle)]
  })
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }
}

// one flat quad per boundary segment, so fill-extrusion can raise it into a wall
function wallQuads(ring: Position[], out: Feature<Polygon>[]) {
  const metreLng = METRE_LAT * Math.cos((ring[0][1] * Math.PI) / 180)
  const half = WALL_M / 2
  for (let i = 0; i < ring.length - 1; i++) {
    const [ax, ay] = ring[i]
    const [bx, by] = ring[i + 1]
    const dx = (bx - ax) * metreLng
    const dy = (by - ay) * METRE_LAT
    const length = Math.hypot(dx, dy)
    if (length < 0.5) continue
    // normal offset, plus a square cap so corners meet
    const nx = ((-dy / length) * half) / metreLng
    const ny = ((dx / length) * half) / METRE_LAT
    const ex = ((dx / length) * half) / metreLng
    const ey = ((dy / length) * half) / METRE_LAT
    out.push({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [ax - ex + nx, ay - ey + ny],
            [bx + ex + nx, by + ey + ny],
            [bx + ex - nx, by + ey - ny],
            [ax - ex - nx, ay - ey - ny],
            [ax - ex + nx, ay - ey + ny],
          ],
        ],
      },
    })
  }
}

function walls(blocks: CanopyBlocks, ids: Set<string>): FeatureCollection {
  const features: Feature<Polygon>[] = []
  blocks.features.forEach((block) => {
    if (!ids.has(block.properties.mb)) return
    const polygons =
      block.geometry.type === 'Polygon' ? [block.geometry.coordinates] : block.geometry.coordinates
    polygons.forEach((rings) => rings.forEach((ring) => wallQuads(ring, features)))
  })
  return { type: 'FeatureCollection', features }
}

const BLOCKS = new WeakMap<MapLibreMap, CanopyBlocks>()
const RUNNING = new WeakMap<MapLibreMap, Map<string, number>>()

function animate(map: MapLibreMap, name: string, ms: number, step: (eased: number) => void) {
  const frames = RUNNING.get(map) ?? new Map<string, number>()
  RUNNING.set(map, frames)
  const running = frames.get(name)
  if (running !== undefined) cancelAnimationFrame(running)

  if (prefersReducedMotion()) return step(1)

  // a rAF timestamp can predate start, so clamp both ends
  const start = performance.now()
  const tick = (now: number) => {
    const t = Math.min(Math.max((now - start) / ms, 0), 1)
    step(1 - (1 - t) ** 3)
    if (t < 1) frames.set(name, requestAnimationFrame(tick))
    else frames.delete(name)
  }
  step(0)
  frames.set(name, requestAnimationFrame(tick))
}

// every paint change repaints the whole map, so this loop stops after a few cycles
function repeat(
  map: MapLibreMap,
  name: string,
  ms: number,
  times: number,
  step: (t: number) => void,
  rest: () => void,
) {
  const frames = RUNNING.get(map) ?? new Map<string, number>()
  RUNNING.set(map, frames)
  const running = frames.get(name)
  if (running !== undefined) cancelAnimationFrame(running)

  if (prefersReducedMotion()) return rest()

  const start = performance.now()
  const tick = (now: number) => {
    const elapsed = Math.max(now - start, 0)
    if (elapsed >= ms * times) {
      frames.delete(name)
      rest()
      return
    }
    step((elapsed % ms) / ms)
    frames.set(name, requestAnimationFrame(tick))
  }
  step(0)
  frames.set(name, requestAnimationFrame(tick))
}

function glow(map: MapLibreMap, opacity: number, width: number, blur: number) {
  map.setPaintProperty('g2g-focus-glow', 'line-opacity', opacity)
  map.setPaintProperty('g2g-focus-glow', 'line-width', width)
  map.setPaintProperty('g2g-focus-glow', 'line-blur', blur)
}

function stop(map: MapLibreMap, name: string) {
  const running = RUNNING.get(map)?.get(name)
  if (running !== undefined) {
    cancelAnimationFrame(running)
    RUNNING.get(map)!.delete(name)
  }
}

export function addGreenLayers(map: MapLibreMap) {
  const [[west, south], [east, north]] = MELBOURNE_BOUNDS
  const layers = map.getStyle().layers
  const buildings = layers.find((layer) => layer.id === 'building')?.id
  const labels = layers.find((layer) => layer.type === 'symbol')?.id

  map.addSource('canopy-heat', {
    type: 'image',
    url: HEAT_IMAGE,
    coordinates: [
      [west, north],
      [east, north],
      [east, south],
      [west, south],
    ],
  })
  map.addSource('canopy', { type: 'geojson', data: EMPTY })
  map.addSource('canopy-wall', { type: 'geojson', data: EMPTY })
  map.addSource('g2g-focus', { type: 'geojson', data: EMPTY })

  map.addLayer(
    {
      id: 'canopy-heat',
      type: 'raster',
      source: 'canopy-heat',
      paint: {
        'raster-opacity': HEAT_OPACITY,
        'raster-resampling': 'linear',
        'raster-saturation': 0.14,
        'raster-contrast': 0.05,
      },
    },
    buildings,
  )
  map.addLayer(
    {
      id: 'canopy-hi-glow',
      type: 'line',
      source: 'canopy',
      filter: ['in', ['get', 'mb'], ['literal', []]],
      paint: { 'line-color': RING_GLOW, 'line-width': 7, 'line-blur': 7, 'line-opacity': 0 },
    },
    labels,
  )
  map.addLayer(
    {
      id: 'canopy-hi',
      type: 'line',
      source: 'canopy',
      filter: ['in', ['get', 'mb'], ['literal', []]],
      paint: { 'line-color': RING, 'line-width': 1.6, 'line-opacity': 0 },
    },
    labels,
  )
  map.addLayer(
    {
      id: 'canopy-wall',
      type: 'fill-extrusion',
      source: 'canopy-wall',
      paint: {
        'fill-extrusion-color': RING_GLOW,
        'fill-extrusion-height': WALL_H,
        'fill-extrusion-opacity': 0,
      },
    },
    labels,
  )
  map.addLayer({
    id: 'g2g-focus-fill',
    type: 'fill',
    source: 'g2g-focus',
    paint: { 'fill-color': RING_GLOW, 'fill-opacity': 0.06 },
  })
  map.addLayer({
    id: 'g2g-focus-glow',
    type: 'line',
    source: 'g2g-focus',
    paint: { 'line-color': RING_GLOW, 'line-width': 14, 'line-blur': 14, 'line-opacity': 0 },
  })
  map.addLayer({
    id: 'g2g-focus-line',
    type: 'line',
    source: 'g2g-focus',
    paint: { 'line-color': RING, 'line-width': 1.75, 'line-blur': 0.5, 'line-opacity': 0 },
  })
}

export function setBlocks(map: MapLibreMap, blocks: CanopyBlocks) {
  BLOCKS.set(map, blocks)
  ;(map.getSource('canopy') as GeoJSONSource).setData(blocks)
}

export function setFocus(map: MapLibreMap, point: { lat: number; lng: number; radiusM: number } | null) {
  const source = map.getSource('g2g-focus') as GeoJSONSource

  if (!point) {
    stop(map, 'focus')
    stop(map, 'pulse')
    source.setData(EMPTY)
    map.setPaintProperty('g2g-focus-line', 'line-opacity', 0)
    map.setPaintProperty('g2g-focus-glow', 'line-opacity', 0)
    return
  }

  animate(map, 'focus', FOCUS_MS, (eased) => {
    const radius = point.radiusM * (0.4 + 0.6 * eased)
    source.setData({ type: 'FeatureCollection', features: [circle(point.lat, point.lng, radius)] })
    map.setPaintProperty('g2g-focus-line', 'line-opacity', eased)
  })

  // halo blooms out of the ring once a second, then rests
  repeat(
    map,
    'pulse',
    PULSE_MS,
    PULSE_TIMES,
    (t) => glow(map, 0.5 * (1 - t) ** 2, 3 + 26 * t, 3 + 22 * t),
    () => glow(map, 0.22, 11, 11),
  )
}

export function highlightBlocks(map: MapLibreMap, ids: string[]) {
  const filter: FilterSpecification = ['in', ['get', 'mb'], ['literal', ids]]
  map.setFilter('canopy-hi', filter)
  map.setFilter('canopy-hi-glow', filter)

  const wall = map.getSource('canopy-wall') as GeoJSONSource
  const blocks = BLOCKS.get(map)

  if (!ids.length) {
    stop(map, 'blocks')
    wall.setData(EMPTY)
    map.setPaintProperty('canopy-hi', 'line-opacity', 0)
    map.setPaintProperty('canopy-hi-glow', 'line-opacity', 0)
    map.setPaintProperty('canopy-wall', 'fill-extrusion-opacity', 0)
    return
  }

  if (blocks) wall.setData(walls(blocks, new Set(ids)))

  animate(map, 'blocks', FLASH_MS, (eased) => {
    map.setPaintProperty('canopy-hi', 'line-opacity', eased)
    map.setPaintProperty('canopy-hi', 'line-width', 3.2 * (1 - eased) + 1.8 * eased)
    map.setPaintProperty('canopy-hi-glow', 'line-opacity', 0.85 * (1 - eased) + 0.35 * eased)
    map.setPaintProperty('canopy-hi-glow', 'line-width', 26 * (1 - eased) + 8 * eased)
    map.setPaintProperty('canopy-wall', 'fill-extrusion-height', WALL_H * eased)
    map.setPaintProperty('canopy-wall', 'fill-extrusion-opacity', 0.55 * eased)
  })
}
