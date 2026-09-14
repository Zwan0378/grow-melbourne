// Address lookups for the Grey-to-Green mode, straight to Photon, the OpenStreetMap
// geocoder built for search-as-you-type.
import type { GeocodeResult, LatLng } from '@/types'

const PHOTON = 'https://photon.komoot.io/api/'
const PHOTON_REVERSE = 'https://photon.komoot.io/reverse'
// Same box the map is limited to: west, south, east, north.
const BBOX = '144.15,-38.6,145.65,-37.45'
const SUGGESTION_LIMIT = 5

interface PhotonFeature {
  geometry: { coordinates: [number, number] }
  properties: {
    name?: string
    housenumber?: string
    street?: string
    district?: string
    city?: string
    postcode?: string
    osm_key?: string
  }
}

// One readable English line: place name, number and street, suburb, city, postcode.
function addressLine({ name, housenumber, street, district, city, postcode }: PhotonFeature['properties']) {
  const parts = [name, [housenumber, street].filter(Boolean).join(' '), district, city, postcode]
  return parts.filter((part, index) => part && parts.indexOf(part) === index).join(', ')
}

// Up to five matches inside Greater Melbourne; a failed request throws.
export async function suggestAddresses(query: string, signal?: AbortSignal): Promise<GeocodeResult[]> {
  const params = new URLSearchParams({ q: query, limit: String(SUGGESTION_LIMIT), lang: 'en', bbox: BBOX })
  const response = await fetch(`${PHOTON}?${params}`, { signal })
  if (!response.ok) throw new Error(`Photon returned ${response.status}`)
  const { features }: { features: PhotonFeature[] } = await response.json()
  return features.map((feature) => ({
    lat: feature.geometry.coordinates[1],
    lng: feature.geometry.coordinates[0],
    displayName: addressLine(feature.properties),
  }))
}

// Null means no address matched.
export async function geocode(query: string): Promise<GeocodeResult | null> {
  return (await suggestAddresses(query))[0] ?? null
}

// The street a point sits on, for the report it goes into; null when nothing is nearby.
export async function streetAt({ lat, lng }: LatLng): Promise<string | null> {
  const params = new URLSearchParams({ lat: String(lat), lon: String(lng), lang: 'en' })
  const response = await fetch(`${PHOTON_REVERSE}?${params}`)
  if (!response.ok) throw new Error(`Photon returned ${response.status}`)
  const { features }: { features: PhotonFeature[] } = await response.json()
  const nearest = features[0]?.properties
  if (!nearest) return null
  return nearest.street ?? (nearest.osm_key === 'highway' ? nearest.name : null) ?? null
}

