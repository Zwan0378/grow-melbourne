import { COUNCILS } from '@/data/councils'
import { MAP_SUBURBS } from '@/data/mapSuburbs'
import { MELBOURNE_POSTCODE_RANGES, SUBURBS } from '@/data/suburbs'
import type { Suburb, SuburbLookup } from '@/types'

const NEAREST_LIMIT_KM = 12

export function isMelbournePostcode(value: string): boolean {
  const code = Number(value)
  if (!Number.isInteger(code)) return false
  return MELBOURNE_POSTCODE_RANGES.some(([from, to]) => code >= from && code <= to)
}

export function lookupSuburb(input: string): SuburbLookup {
  const query = input.trim()
  if (!query) return { kind: 'empty' }

  if (/^\d{3,4}$/.test(query)) {
    const matches = SUBURBS.filter((s) => s.postcode === query)
    if (matches.length) {
      return { kind: 'found', suburb: matches[0], siblings: matches.slice(1) }
    }
    return isMelbournePostcode(query) ? { kind: 'unknown', query } : { kind: 'outside', query }
  }

  const needle = query.toLowerCase()
  const suburb =
    SUBURBS.find((s) => s.name.toLowerCase() === needle) ??
    SUBURBS.find((s) => s.name.toLowerCase().startsWith(needle)) ??
    SUBURBS.find((s) => s.name.toLowerCase().includes(needle))

  if (suburb) {
    const siblings = SUBURBS.filter((s) => s.postcode === suburb.postcode && s.name !== suburb.name)
    return { kind: 'found', suburb, siblings }
  }

  const council = COUNCILS.find(
    (c) => c.name.toLowerCase() === needle || c.name.toLowerCase().startsWith(needle),
  )
  if (council) {
    const first = SUBURBS.find((s) => s.council.id === council.id)
    if (first) return { kind: 'found', suburb: first, siblings: [] }
  }

  return { kind: 'unknown', query }
}

export function suburbAt(lat: number, lng: number): Suburb | null {
  let nearest = MAP_SUBURBS[0]
  let shortest = Infinity

  for (const candidate of MAP_SUBURBS) {
    const x = (candidate.lng - lng) * 88
    const y = (candidate.lat - lat) * 111
    const distance = Math.hypot(x, y)
    if (distance < shortest) {
      shortest = distance
      nearest = candidate
    }
  }

  if (shortest > NEAREST_LIMIT_KM) return null
  return SUBURBS.find((suburb) => suburb.name === nearest.name) ?? null
}
