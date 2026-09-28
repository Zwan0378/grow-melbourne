import type { MapLibreMap, PaddingOptions } from 'maplibre-gl'

import { COUNCILS } from '@/data/councils'
import { MELBOURNE_CENTRE, fitBounds, flyTo, withinMelbourne } from '@/library/map/mapSetup'
import { addressLine, photon } from '@/library/search/addressSearch'
import { lookupSuburb } from '@/library/search/suburbSearch'

export type Bounds = [[number, number], [number, number]]

export type PlaceTarget =
  | { kind: 'area'; name: string; bounds: Bounds }
  | { kind: 'point'; name: string; lat: number; lng: number; zoom: number }

export type PlaceLookup =
  | { kind: 'empty' }
  | { kind: 'found'; target: PlaceTarget }
  | { kind: 'outside'; query: string }
  | { kind: 'unknown'; query: string }

const SUBURB_ZOOM = 14
const ADDRESS_ZOOM = 16

type Ring = number[][]

interface LgaFeature {
  properties: { id: string }
  geometry: { type: string; coordinates: Ring[] | Ring[][] }
}

export function flyToPlace(map: MapLibreMap, target: PlaceTarget, padding: PaddingOptions | number, duration: number) {
  if (target.kind === 'area') {
    fitBounds(map, target.bounds, { padding, pitch: 0, maxZoom: 15, duration, essential: true })
    return
  }
  flyTo(map, { center: [target.lng, target.lat], zoom: target.zoom, padding, duration, essential: true })
}

export const PLACE_NOTES = {
  outside: (query: string) => `${query} is outside Greater Melbourne. This map covers the Greater Melbourne area only.`,
  unknown: (query: string) => `We could not find "${query}". Try a suburb, street address or council.`,
  down: 'The address service is not responding. Try again in a moment.',
}

async function councilBounds(id: string): Promise<Bounds> {
  const { features } = (await import('@/data/councilShapes.json')).default as { features: LgaFeature[] }
  const { geometry } = features.find((feature) => feature.properties.id === id)!
  const rings = geometry.type === 'Polygon' ? (geometry.coordinates as Ring[]) : (geometry.coordinates as Ring[][]).flat()
  const bounds: Bounds = [
    [Infinity, Infinity],
    [-Infinity, -Infinity],
  ]
  rings.flat().forEach(([lng, lat]) => {
    bounds[0][0] = Math.min(bounds[0][0], lng)
    bounds[0][1] = Math.min(bounds[0][1], lat)
    bounds[1][0] = Math.max(bounds[1][0], lng)
    bounds[1][1] = Math.max(bounds[1][1], lat)
  })
  return bounds
}

export async function locatePlace(query: string): Promise<PlaceLookup> {
  const text = query.trim()
  if (!text) return { kind: 'empty' }

  const needle = text.toLowerCase().replace(/^(city|shire) of /, '')
  const council = COUNCILS.find((c) => c.name.toLowerCase() === needle)
  if (council) {
    return { kind: 'found', target: { kind: 'area', name: council.name, bounds: await councilBounds(council.id) } }
  }

  const suburb = lookupSuburb(text)
  if (suburb.kind === 'outside') return { kind: 'outside', query: text }
  if (suburb.kind === 'found') {
    const { name, lat, lng } = suburb.suburb
    return { kind: 'found', target: { kind: 'point', name, lat, lng, zoom: SUBURB_ZOOM } }
  }

  const [feature] = await photon({
    q: text,
    limit: '1',
    lang: 'en',
    lat: String(MELBOURNE_CENTRE.lat),
    lon: String(MELBOURNE_CENTRE.lng),
  })
  if (!feature) return { kind: 'unknown', query: text }

  const [lng, lat] = feature.geometry.coordinates
  if (!withinMelbourne({ lat, lng })) return { kind: 'outside', query: text }
  const name = addressLine(feature.properties)
  const extent = feature.properties.extent
  if (extent) {
    const [west, north, east, south] = extent
    return { kind: 'found', target: { kind: 'area', name, bounds: [[west, south], [east, north]] } }
  }
  return { kind: 'found', target: { kind: 'point', name, lat, lng, zoom: ADDRESS_ZOOM } }
}
