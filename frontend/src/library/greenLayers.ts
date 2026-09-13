// Map layers for the Grey-to-Green mode: the canopy heat map image, the searched
// address with its radius, and the mesh blocks picked from the panel.
import type { GeoJSONSource, MapLibreMap } from 'maplibre-gl'
import type { Feature, FeatureCollection, Polygon } from 'geojson'

import { MELBOURNE_BOUNDS } from '@/library/map'
import type { CanopyBlocks } from '@/types'

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }

// Built by backend/engine2/build_canopy_raster.py over the same bounds.
const HEAT_IMAGE = `${import.meta.env.BASE_URL}canopy/melbourne-canopy.png`
const HEAT_OPACITY = 150 / 255

// Canopy percent to colour, the same ramp the image was painted with. Used for the legend.
export const CANOPY_STOPS: [number, string][] = [
  [0, '#c8180c'],
  [15, '#e6b400'],
  [35, '#178f3f'],
]

// Circle polygon around a point, in degrees.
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

// Adds every source and layer once per style load. Block data is set separately.
export function addGreenLayers(map: MapLibreMap) {
  const [[west, south], [east, north]] = MELBOURNE_BOUNDS
  const layers = map.getStyle().layers
  // Below the base map's buildings and roads, so they stay grey on top of the colour.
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
  map.addSource('g2g-focus', { type: 'geojson', data: EMPTY })

  map.addLayer(
    {
      id: 'canopy-heat',
      type: 'raster',
      source: 'canopy-heat',
      paint: { 'raster-opacity': HEAT_OPACITY, 'raster-resampling': 'linear' },
    },
    buildings,
  )
  map.addLayer(
    {
      id: 'canopy-hi',
      type: 'line',
      source: 'canopy',
      filter: ['in', ['get', 'mb'], ['literal', []]],
      paint: { 'line-color': '#1f2a22', 'line-width': 2 },
    },
    labels,
  )
  map.addLayer({
    id: 'g2g-focus-fill',
    type: 'fill',
    source: 'g2g-focus',
    paint: { 'fill-color': 'rgba(31,42,34,0.06)' },
  })
  map.addLayer({
    id: 'g2g-focus-line',
    type: 'line',
    source: 'g2g-focus',
    paint: { 'line-color': '#1f2a22', 'line-width': 1.5, 'line-dasharray': [3, 3] },
  })
}

export function setBlocks(map: MapLibreMap, blocks: CanopyBlocks) {
  ;(map.getSource('canopy') as GeoJSONSource).setData(blocks)
}

export function setFocus(map: MapLibreMap, point: { lat: number; lng: number; radiusM: number } | null) {
  ;(map.getSource('g2g-focus') as GeoJSONSource).setData(
    point ? { type: 'FeatureCollection', features: [circle(point.lat, point.lng, point.radiusM)] } : EMPTY,
  )
}

export function highlightBlocks(map: MapLibreMap, ids: string[]) {
  map.setFilter('canopy-hi', ['in', ['get', 'mb'], ['literal', ids]])
}
