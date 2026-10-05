import { COUNCILS } from '@/data/councils'
import { MELBOURNE_POSTCODE_RANGES, SUBURBS, UNIQUE_SUBURBS } from '@/data/suburbs'
import { councilAt } from '@/library/search/councilSearch'
import type { LatLng, Suburb, SuburbLookup, SuburbSuggestion } from '@/types'

const NEAREST_LIMIT_KM = 6
const SUGGESTION_LIMIT = 6

function isMelbournePostcode(value: string): boolean {
  const code = Number(value)
  if (!Number.isInteger(code)) return false
  return MELBOURNE_POSTCODE_RANGES.some(([from, to]) => code >= from && code <= to)
}

export function suburbKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
}

export function suburbBySlug(slug: string): Suburb | null {
  return UNIQUE_SUBURBS.find((s) => suburbKey(s.name) === slug) ?? null
}

export function suggestSuburbs(input: string): SuburbSuggestion[] {
  const needle = input.trim().toLowerCase()
  if (!needle) return []
  const matches = /^\d+$/.test(needle)
    ? UNIQUE_SUBURBS.filter((s) => s.postcode.startsWith(needle))
    : UNIQUE_SUBURBS.filter((s) => s.name.toLowerCase().startsWith(needle))
  return matches
    .slice(0, SUGGESTION_LIMIT)
    .map((s) => ({ name: s.name, postcode: s.postcode, meta: s.council.name }))
}

export function lookupSuburb(input: string): SuburbLookup {
  const query = input.trim()
  if (!query) return { kind: 'empty' }

  if (/^\d{3,4}$/.test(query)) {
    const match = UNIQUE_SUBURBS.find((s) => s.postcode === query)
    if (match) return { kind: 'found', suburb: match }
    return isMelbournePostcode(query) ? { kind: 'unknown', query } : { kind: 'outside', query }
  }

  const needle = query.toLowerCase()
  const suburb =
    UNIQUE_SUBURBS.find((s) => s.name.toLowerCase() === needle) ??
    UNIQUE_SUBURBS.find((s) => s.name.toLowerCase().startsWith(needle)) ??
    UNIQUE_SUBURBS.find((s) => s.name.toLowerCase().includes(needle))

  if (suburb) return { kind: 'found', suburb }

  const council = COUNCILS.find(
    (c) => c.name.toLowerCase() === needle || c.name.toLowerCase().startsWith(needle),
  )
  if (council) {
    const first = SUBURBS.find((s) => s.council.id === council.id)
    if (first) return { kind: 'found', suburb: first }
  }

  return { kind: 'unknown', query }
}

// the suburb whose centre is nearest, within NEAREST_LIMIT_KM; councilId narrows it to that council's suburbs
export function suburbAt(lat: number, lng: number, councilId?: string): Suburb | null {
  let nearest: Suburb | null = null
  let shortest = Infinity

  for (const suburb of SUBURBS) {
    if (councilId && suburb.council.id !== councilId) continue
    const x = (suburb.lng - lng) * 88
    const y = (suburb.lat - lat) * 111
    const distance = Math.hypot(x, y)
    if (distance < shortest) {
      shortest = distance
      nearest = suburb
    }
  }

  return shortest > NEAREST_LIMIT_KM ? null : nearest
}

// for a report: the council comes from its boundary, so a point near a border is not handed to the neighbour
// and a point outside every council (the bay, say) gets no suburb at all
export async function suburbForReport(point: LatLng): Promise<Suburb | null> {
  const council = await councilAt(point.lat, point.lng)
  return council ? suburbAt(point.lat, point.lng, council.id) : null
}

// the key a report is filed under; the council part keeps a name shared by two councils apart
export function reportKey(suburb: Suburb): string {
  return `${suburbKey(suburb.name)}--${suburb.council.id}`
}
