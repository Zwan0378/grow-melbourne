import type { GeocodeResult, LatLng } from '@/types'

const PHOTON = 'https://photon.komoot.io/api/'
const PHOTON_REVERSE = 'https://photon.komoot.io/reverse'
const BBOX = '144.15,-38.6,145.65,-37.45'
const SUGGESTION_LIMIT = 5
// a street lookup that hangs must not hold up a report; past this the report goes out without a street
const REVERSE_TIMEOUT_MS = 5000

export interface PhotonFeature {
  geometry: { coordinates: [number, number] }
  properties: {
    name?: string
    housenumber?: string
    street?: string
    district?: string
    city?: string
    postcode?: string
    osm_key?: string
    extent?: [number, number, number, number]
  }
}

export async function photon(params: Record<string, string>, signal?: AbortSignal): Promise<PhotonFeature[]> {
  const response = await fetch(`${PHOTON}?${new URLSearchParams(params)}`, { signal })
  if (!response.ok) throw new Error(`Photon returned ${response.status}`)
  const { features }: { features: PhotonFeature[] } = await response.json()
  return features
}

export function addressLine({ name, housenumber, street, district, city, postcode }: PhotonFeature['properties']) {
  const parts = [name, [housenumber, street].filter(Boolean).join(' '), district, city, postcode]
  return parts.filter((part, index) => part && parts.indexOf(part) === index).join(', ')
}

export async function suggestAddresses(query: string, signal?: AbortSignal): Promise<GeocodeResult[]> {
  const features = await photon({ q: query, limit: String(SUGGESTION_LIMIT), lang: 'en', bbox: BBOX }, signal)
  return features.map((feature) => ({
    lat: feature.geometry.coordinates[1],
    lng: feature.geometry.coordinates[0],
    displayName: addressLine(feature.properties),
  }))
}

export async function geocode(query: string): Promise<GeocodeResult | null> {
  return (await suggestAddresses(query))[0] ?? null
}

async function reverse({ lat, lng }: LatLng): Promise<PhotonFeature['properties'] | null> {
  const params = new URLSearchParams({ lat: String(lat), lon: String(lng), lang: 'en' })
  const response = await fetch(`${PHOTON_REVERSE}?${params}`, { signal: AbortSignal.timeout(REVERSE_TIMEOUT_MS) })
  if (!response.ok) throw new Error(`Photon returned ${response.status}`)
  const { features }: { features: PhotonFeature[] } = await response.json()
  return features[0]?.properties ?? null
}

export async function streetAt(point: LatLng): Promise<string | null> {
  const nearest = await reverse(point)
  if (!nearest) return null
  return nearest.street ?? (nearest.osm_key === 'highway' ? nearest.name : null) ?? null
}

export async function addressAt(point: LatLng): Promise<string | null> {
  const nearest = await reverse(point)
  return nearest ? addressLine(nearest) || null : null
}

