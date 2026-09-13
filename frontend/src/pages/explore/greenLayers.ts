// Map layers for the Grey-to-Green mode: graded street corridors, canopy and parks,
// the pilot area outlines, and the searched address with its radius.
import type { ExpressionSpecification, GeoJSONSource, MapLibreMap } from 'maplibre-gl'
import type { Feature, FeatureCollection, Polygon } from 'geojson'

import { gradeColour } from '@/library/map'
import type { GreenArea, GreenLayers, GreenStreets } from '@/types'

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }

// Metres per pixel at Melbourne's latitude: 120.8 at zoom 10, halving each zoom.
const PX_PER_METRE_Z10 = 1 / 120.8
const PX_PER_METRE_Z22 = 1 / 0.0295

// Full corridor width in metres by OSM highway tag, matching engine2's half widths.
const CORRIDOR_WIDTH_M: ExpressionSpecification = [
  'match',
  ['get', 'highway'],
  'motorway', 40,
  'trunk', 36,
  ['primary', 'primary_link'], 30,
  ['secondary', 'secondary_link'], 24,
  ['tertiary', 'tertiary_link'], 20,
  ['service', 'track'], 10,
  ['footway', 'path', 'cycleway', 'pedestrian', 'steps'], 6,
  15,
]

const CORRIDOR_PX: ExpressionSpecification = [
  'max',
  2,
  [
    'interpolate',
    ['exponential', 2],
    ['zoom'],
    10, ['*', CORRIDOR_WIDTH_M, PX_PER_METRE_Z10],
    22, ['*', CORRIDOR_WIDTH_M, PX_PER_METRE_Z22],
  ],
]

const GRADE_COLOUR: ExpressionSpecification = [
  'step',
  ['get', 'grade'],
  gradeColour(1),
  3, gradeColour(3),
  4, gradeColour(4),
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

function bboxPolygon(area: GreenArea): Feature<Polygon> {
  const [w, s, e, n] = area.bbox
  return {
    type: 'Feature',
    properties: { area: area.area },
    geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
  }
}

// Adds every source and layer once per style load. Data is set separately.
export function addGreenLayers(map: MapLibreMap) {
  const labels = map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id

  map.addSource('g2g-areas', { type: 'geojson', data: EMPTY })
  map.addSource('g2g-green', { type: 'geojson', data: EMPTY })
  map.addSource('g2g-streets', { type: 'geojson', data: EMPTY })
  map.addSource('g2g-focus', { type: 'geojson', data: EMPTY })

  map.addLayer(
    {
      id: 'g2g-green-fill',
      type: 'fill',
      source: 'g2g-green',
      paint: {
        'fill-color': ['match', ['get', 'layer'], 'park', 'rgba(120,190,110,0.32)', 'rgba(62,154,99,0.28)'],
      },
    },
    labels,
  )
  map.addLayer(
    {
      id: 'g2g-streets-line',
      type: 'line',
      source: 'g2g-streets',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': GRADE_COLOUR, 'line-width': CORRIDOR_PX, 'line-opacity': 0.55 },
    },
    labels,
  )
  map.addLayer(
    {
      id: 'g2g-streets-hi',
      type: 'line',
      source: 'g2g-streets',
      filter: ['==', ['get', 'osm_id'], -1],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': GRADE_COLOUR, 'line-width': ['*', CORRIDOR_PX, 1.3], 'line-opacity': 0.95 },
    },
    labels,
  )
  map.addLayer({
    id: 'g2g-areas-line',
    type: 'line',
    source: 'g2g-areas',
    paint: { 'line-color': '#2a7047', 'line-width': 1.5, 'line-dasharray': [4, 3] },
  })
  map.addLayer({
    id: 'g2g-focus-fill',
    type: 'fill',
    source: 'g2g-focus',
    paint: { 'fill-color': 'rgba(42,112,71,0.07)' },
  })
  map.addLayer({
    id: 'g2g-focus-line',
    type: 'line',
    source: 'g2g-focus',
    paint: { 'line-color': '#2a7047', 'line-width': 1.5, 'line-dasharray': [3, 3] },
  })
}

export function setPilotAreas(map: MapLibreMap, areas: GreenArea[]) {
  ;(map.getSource('g2g-areas') as GeoJSONSource).setData({
    type: 'FeatureCollection',
    features: areas.map(bboxPolygon),
  })
}

export function setStreets(map: MapLibreMap, streets: GreenStreets | null, green: GreenLayers | null) {
  ;(map.getSource('g2g-streets') as GeoJSONSource).setData(streets ?? EMPTY)
  ;(map.getSource('g2g-green') as GeoJSONSource).setData(green ?? EMPTY)
}

export function setFocus(map: MapLibreMap, point: { lat: number; lng: number; radiusM: number } | null) {
  ;(map.getSource('g2g-focus') as GeoJSONSource).setData(
    point ? { type: 'FeatureCollection', features: [circle(point.lat, point.lng, point.radiusM)] } : EMPTY,
  )
}

export function highlightStreet(map: MapLibreMap, osmId: number | null) {
  map.setFilter('g2g-streets-hi', ['==', ['get', 'osm_id'], osmId ?? -1])
}
