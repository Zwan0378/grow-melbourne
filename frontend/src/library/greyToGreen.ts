// Grey-to-Green (Epic 4) runs in the browser: engine2's exports are static files
// under public/grey-to-green, and addresses go straight to OpenStreetMap Nominatim.
import { GREEN_AREAS } from '@/data/greenAreas'
import type { GeocodeResult, GreenArea, GreenLayers, GreenStreets, LatLng, NeighbourhoodGreen } from '@/types'

const DATA_BASE = `${import.meta.env.BASE_URL}grey-to-green`
const NOMINATIM = 'https://nominatim.openstreetmap.org/search'
// Same box the map is limited to: left, top, right, bottom.
const VIEWBOX = '144.15,-37.45,145.65,-38.6'

// Same radius engine2 uses for the neighbourhood grade.
export const RADIUS_M = 200

type StreetFeature = GreenStreets['features'][number]

async function load<T>(file: string): Promise<T> {
  const response = await fetch(`${DATA_BASE}/${file}`)
  if (!response.ok) throw new Error(`${file} returned ${response.status}`)
  return response.json()
}

export function fetchGreenStreets(area: string): Promise<GreenStreets> {
  return load(`${area}.geojson`)
}

export function fetchGreenLayers(area: string): Promise<GreenLayers> {
  return load(`${area}.green.geojson`)
}

// Null means no address matched; a failed request throws. Nominatim allows one request a second.
export async function geocode(query: string): Promise<GeocodeResult | null> {
  const params = new URLSearchParams({
    format: 'jsonv2',
    q: query,
    limit: '1',
    countrycodes: 'au',
    viewbox: VIEWBOX,
    bounded: '1',
  })
  const response = await fetch(`${NOMINATIM}?${params}`)
  if (!response.ok) throw new Error(`Nominatim returned ${response.status}`)
  const results: { lat: string; lon: string; display_name: string }[] = await response.json()
  if (!results.length) return null
  const top = results[0]
  return { lat: Number(top.lat), lng: Number(top.lon), displayName: top.display_name }
}

export function areaAt(point: LatLng): GreenArea | null {
  return (
    GREEN_AREAS.find(
      ({ bbox: [west, south, east, north] }) =>
        point.lng >= west && point.lng <= east && point.lat >= south && point.lat <= north,
    ) ?? null
  )
}

// Metres from the point to the nearest part of the street.
function distanceM(street: StreetFeature, point: LatLng): number {
  const kx = 111320 * Math.cos((point.lat * Math.PI) / 180)
  const ky = 111320
  const coords = street.geometry.coordinates
  let nearest = Infinity
  for (let i = 1; i < coords.length; i++) {
    const ax = (coords[i - 1][0] - point.lng) * kx
    const ay = (coords[i - 1][1] - point.lat) * ky
    const dx = (coords[i][0] - point.lng) * kx - ax
    const dy = (coords[i][1] - point.lat) * ky - ay
    const length = dx * dx + dy * dy
    const t = length === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length))
    nearest = Math.min(nearest, Math.hypot(ax + t * dx, ay + t * dy))
  }
  return nearest
}

export function streetsWithin(streets: GreenStreets, point: LatLng): StreetFeature[] {
  return streets.features.filter((street) => distanceM(street, point) <= RADIUS_M)
}

function gradeFromRate(rate: number): number {
  if (rate < 0.05) return 1
  if (rate < 0.15) return 2
  if (rate < 0.3) return 3
  if (rate < 0.5) return 4
  return 5
}

// Same aggregation as engine2: corridor-area-weighted mean green rate, graded on fixed thresholds.
export function neighbourhoodGreen(nearby: StreetFeature[], area: string): NeighbourhoodGreen | null {
  const weight = nearby.reduce((sum, street) => sum + street.properties.corridor_area_m2, 0)
  if (!weight) return null
  const rate =
    nearby.reduce((sum, street) => sum + street.properties.green_rate * street.properties.corridor_area_m2, 0) /
    weight
  return {
    green_rate: Math.round(rate * 1e4) / 1e4,
    grade: gradeFromRate(rate),
    streets_considered: nearby.length,
    radius_m: RADIUS_M,
    area,
  }
}
