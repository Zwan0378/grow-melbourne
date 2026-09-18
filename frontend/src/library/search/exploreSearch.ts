import { COUNCILS } from '@/data/councils'
import { SUBURBS } from '@/data/suburbs'
import { suggestAddresses } from '@/library/search/addressSearch'
import type { Spot } from '@/types'

export interface PlaceSuggestion {
  id: string
  label: string
  detail: string | null
  meta: string
  spot?: Spot
}

const SPOT_LIMIT = 3
const SUBURB_LIMIT = 4
const COUNCIL_LIMIT = 2
const ADDRESS_LIMIT = 3

const UNIQUE_SUBURBS = SUBURBS.filter((s, index) => SUBURBS.findIndex((o) => o.name === s.name) === index).sort(
  (a, b) => (b.population ?? -1) - (a.population ?? -1),
)

function reportsIn(spots: Spot[], match: (spot: Spot) => boolean): string {
  const count = spots.filter(match).length
  if (!count) return 'No reports yet'
  return `${count} reported`
}

export function localPlaces(input: string, spots: Spot[]): PlaceSuggestion[] {
  const needle = input.trim().toLowerCase()
  if (!needle) return []
  const digits = /^\d+$/.test(needle)

  const matchedSpots = digits
    ? []
    : spots
        .filter(
          (spot) =>
            spot.suburb.toLowerCase().includes(needle) ||
            (spot.street ?? '').toLowerCase().includes(needle) ||
            spot.council.toLowerCase().includes(needle),
        )
        .sort((a, b) => b.score - a.score)
        .slice(0, SPOT_LIMIT)
        .map((spot) => ({
          id: `spot:${spot.id}`,
          label: spot.street ?? `${spot.suburb} area`,
          detail: spot.suburb,
          meta: `${spot.reports} ${spot.reports === 1 ? 'report' : 'reports'}`,
          spot,
        }))

  const suburbs = UNIQUE_SUBURBS.filter((suburb) =>
    digits ? suburb.postcode.startsWith(needle) : suburb.name.toLowerCase().startsWith(needle),
  )
    .slice(0, SUBURB_LIMIT)
    .map((suburb) => ({
      id: `suburb:${suburb.name}`,
      label: suburb.name,
      detail: suburb.postcode,
      meta: reportsIn(spots, (spot) => spot.suburb === suburb.name),
    }))

  const councils = digits
    ? []
    : COUNCILS.filter((council) => council.name.toLowerCase().startsWith(needle))
        .slice(0, COUNCIL_LIMIT)
        .map((council) => ({
          id: `council:${council.id}`,
          label: council.name,
          detail: 'Council',
          meta: reportsIn(spots, (spot) => spot.council === council.name),
        }))

  return [...matchedSpots, ...suburbs, ...councils]
}

export async function addressPlaces(input: string, signal: AbortSignal): Promise<PlaceSuggestion[]> {
  const places = await suggestAddresses(input, signal)
  return places.slice(0, ADDRESS_LIMIT).map((place) => ({
    id: `address:${place.lat},${place.lng}`,
    label: place.displayName,
    detail: null,
    meta: 'Address',
  }))
}
