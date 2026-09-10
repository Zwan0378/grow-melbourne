// Finds the councils behind a suburb name or postcode, and the council at a point.
import { LOCALITY_COUNCILS } from '@/data/councilAreas'
import { COUNCILS } from '@/data/councils'
import { SUBURBS } from '@/data/suburbs'
import type { Council, CouncilLookup, Locality, SuburbSuggestion } from '@/types'

const SESSION_KEY = 'gm-suburb'
const SUGGESTION_LIMIT = 6

const councilById = new Map(COUNCILS.map((council) => [council.id, council]))
const suburbByName = new Map(SUBURBS.map((suburb) => [suburb.name, suburb]))

const population = (name: string) => suburbByName.get(name)?.population ?? -1

// Most residents first, so a short query surfaces the busiest suburbs.
export const LOCALITIES: Locality[] = LOCALITY_COUNCILS.map(([name, ...ids]) => ({
  name,
  postcode: suburbByName.get(name)?.postcode ?? null,
  councils: ids.map((id) => councilById.get(id)!),
})).sort((a, b) => population(b.name) - population(a.name))

export function findCouncil(id: string): Council | undefined {
  return councilById.get(id)
}

export function suggestLocalities(input: string): SuburbSuggestion[] {
  const needle = input.trim().toLowerCase()
  if (!needle) return []
  const matches = /^\d+$/.test(needle)
    ? LOCALITIES.filter((l) => l.postcode?.startsWith(needle))
    : LOCALITIES.filter((l) => l.name.toLowerCase().startsWith(needle))
  return matches.slice(0, SUGGESTION_LIMIT).map((l) => ({
    name: l.name,
    postcode: l.postcode,
    meta: l.councils.map((c) => c.name).join(' · '),
  }))
}

export function lookupCouncils(input: string): CouncilLookup {
  const query = input.trim()
  if (!query) return { kind: 'empty' }

  if (/^\d{3,4}$/.test(query)) {
    const hits = LOCALITIES.filter((l) => l.postcode === query)
    if (!hits.length) return { kind: 'unknown', query }
    const councils = [...new Set(hits.flatMap((l) => l.councils))]
    return { kind: 'found', place: hits.length === 1 ? hits[0].name : `Postcode ${query}`, councils }
  }

  const needle = query.toLowerCase()
  const hit =
    LOCALITIES.find((l) => l.name.toLowerCase() === needle) ??
    LOCALITIES.find((l) => l.name.toLowerCase().startsWith(needle))
  return hit ? { kind: 'found', place: hit.name, councils: hit.councils } : { kind: 'unknown', query }
}

// The home page remembers the suburb so the Councils page can start from it.
export function rememberSuburb(name: string) {
  sessionStorage.setItem(SESSION_KEY, name)
}

export function rememberedSuburb(): string | null {
  return sessionStorage.getItem(SESSION_KEY)
}

type Ring = number[][]

interface LgaFeature {
  properties: { id: string }
  geometry: { type: string; coordinates: Ring[] | Ring[][] }
}

function inRing(ring: Ring, lng: number, lat: number): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

function inPolygon(polygon: Ring[], lng: number, lat: number): boolean {
  return inRing(polygon[0], lng, lat) && !polygon.slice(1).some((hole) => inRing(hole, lng, lat))
}

// Point in council outline. The outlines load only when someone asks for their location.
export async function councilAt(lat: number, lng: number): Promise<Council | null> {
  const { features } = (await import('@/data/lgaPolygons.json')).default as { features: LgaFeature[] }
  const hit = features.find(({ geometry }) =>
    geometry.type === 'Polygon'
      ? inPolygon(geometry.coordinates as Ring[], lng, lat)
      : (geometry.coordinates as Ring[][]).some((polygon) => inPolygon(polygon, lng, lat)),
  )
  return hit ? councilById.get(hit.properties.id)! : null
}
