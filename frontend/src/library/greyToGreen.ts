// Grey-to-Green (Epic 4) runs in the browser: the mesh block canopy file is a static
// asset, and addresses go straight to Photon, the OpenStreetMap geocoder built for search-as-you-type.
import type { CanopyBlocks, GeocodeResult, LandUseCover, LatLng, NeighbourhoodCanopy } from '@/types'

const DATA_URL = `${import.meta.env.BASE_URL}canopy/melbourne-canopy.geojson`
const PHOTON = 'https://photon.komoot.io/api/'
// Same box the map is limited to: west, south, east, north.
const BBOX = '144.15,-38.6,145.65,-37.45'
const SUGGESTION_LIMIT = 5

export const RADIUS_M = 200

type Block = CanopyBlocks['features'][number]

export async function fetchCanopyBlocks(): Promise<CanopyBlocks> {
  const response = await fetch(DATA_URL)
  if (!response.ok) throw new Error(`canopy data returned ${response.status}`)
  return response.json()
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] }
  properties: {
    name?: string
    housenumber?: string
    street?: string
    district?: string
    city?: string
    postcode?: string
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

function gradeFromRate(rate: number): number {
  if (rate < 0.05) return 1
  if (rate < 0.15) return 2
  if (rate < 0.3) return 3
  if (rate < 0.5) return 4
  return 5
}

// Outer ring of a block in metres, with the point at the origin.
function ringAround(block: Block, point: LatLng): number[][] {
  const kx = 111320 * Math.cos((point.lat * Math.PI) / 180)
  return block.geometry.coordinates[0].map(([lng, lat]) => [(lng - point.lng) * kx, (lat - point.lat) * 111320])
}

function ringArea(ring: number[][]): number {
  let sum = 0
  for (let i = 1; i < ring.length; i++) {
    sum += ring[i - 1][0] * ring[i][1] - ring[i][0] * ring[i - 1][1]
  }
  return Math.abs(sum) / 2
}

// Ray cast from the origin along the x axis.
function containsOrigin(ring: number[][]): boolean {
  let inside = false
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1]
    const [bx, by] = ring[i]
    if (ay > 0 !== by > 0 && ax + ((0 - ay) / (by - ay)) * (bx - ax) > 0) inside = !inside
  }
  return inside
}

// Blocks that contain the point or have a corner within the radius, with their area.
function blocksNear(blocks: CanopyBlocks, point: LatLng): { block: Block; area: number }[] {
  const near: { block: Block; area: number }[] = []
  for (const block of blocks.features) {
    const ring = ringAround(block, point)
    if (ring.some(([x, y]) => Math.hypot(x, y) <= RADIUS_M) || containsOrigin(ring)) {
      near.push({ block, area: ringArea(ring) })
    }
  }
  return near
}

// Area-weighted canopy over the blocks within the radius, graded on engine2's thresholds,
// plus the same figure split by land use.
export function neighbourhoodCanopy(blocks: CanopyBlocks, point: LatLng): NeighbourhoodCanopy | null {
  const near = blocksNear(blocks, point)
  const total = near.reduce((sum, { area }) => sum + area, 0)
  if (!total) return null

  const byUse = new Map<string, { area: number; weighted: number; ids: string[] }>()
  let weighted = 0
  for (const { block, area } of near) {
    const { cat, canopy, mb } = block.properties
    weighted += canopy * area
    const use = byUse.get(cat) ?? { area: 0, weighted: 0, ids: [] }
    use.area += area
    use.weighted += canopy * area
    use.ids.push(mb)
    byUse.set(cat, use)
  }

  const landUse: LandUseCover[] = [...byUse]
    .sort((a, b) => b[1].area - a[1].area)
    .map(([cat, use]) => ({ cat, canopy: Math.round((use.weighted / use.area) * 10) / 10, ids: use.ids }))

  const canopy = weighted / total
  return {
    canopy: Math.round(canopy * 10) / 10,
    grade: gradeFromRate(canopy / 100),
    blocks: near.length,
    landUse,
  }
}
