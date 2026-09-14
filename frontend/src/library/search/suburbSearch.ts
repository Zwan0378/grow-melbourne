// Finds a suburb by name, postcode, or nearest coordinate within 6 km.
import { COUNCILS } from '@/data/councils'
import { MELBOURNE_POSTCODE_RANGES, SUBURBS } from '@/data/suburbs'
import type { Suburb, SuburbLookup, SuburbSuggestion } from '@/types'

const NEAREST_LIMIT_KM = 6
const SUGGESTION_LIMIT = 6

// One entry per suburb name (the first row of a repeated name), most residents first
// (ABS 2021), so the busiest matches show. Suggestions and lookups both read this list,
// so pressing Enter lands on the same suburb the top suggestion shows.
const UNIQUE_SUBURBS = SUBURBS.filter((s, index) => SUBURBS.findIndex((o) => o.name === s.name) === index).sort(
  (a, b) => (b.population ?? -1) - (a.population ?? -1),
)

function isMelbournePostcode(value: string): boolean {
  const code = Number(value)
  if (!Number.isInteger(code)) return false
  return MELBOURNE_POSTCODE_RANGES.some(([from, to]) => code >= from && code <= to)
}

export function suburbKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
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

export function suburbAt(lat: number, lng: number): Suburb | null {
  let nearest: Suburb | null = null
  let shortest = Infinity

  for (const suburb of SUBURBS) {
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
