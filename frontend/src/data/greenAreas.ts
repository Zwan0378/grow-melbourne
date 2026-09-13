// Pilot areas with Grey-to-Green street data, built offline by backend/engine2.
// Each area's GeoJSON lives in public/grey-to-green; bbox is [west, south, east, north].
import type { GreenArea } from '@/types'

export const GREEN_AREAS: GreenArea[] = [
  { area: 'carlton', bbox: [144.9572575, -37.8094366, 144.9824059, -37.7924093], streetCount: 2861 },
  { area: 'essendon', bbox: [144.8924254, -37.7606725, 144.9207583, -37.7364951], streetCount: 816 },
  { area: 'tarneit', bbox: [144.6597524, -37.8435872, 144.6871314, -37.8230838], streetCount: 716 },
]
