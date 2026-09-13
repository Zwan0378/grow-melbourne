// Shared data shapes used across the whole app.
import type { FeatureCollection, LineString, MultiPolygon } from 'geojson'

export type HeatBand = 'Very high' | 'High' | 'Moderate' | 'Low'

export type CanopyLevel = 'suburb' | 'council'

export type GoalBasis = 'council' | 'region'

export interface LatLng {
  lat: number
  lng: number
}

export interface Council {
  id: string
  name: string
  formerName?: string
  region: string
  canopy: number
  heat: number
  tall: number
  goal: number
  goalYear: number
  goalBasis: GoalBasis
  goalSource: string
  trees: number
  perYear: number
}

export interface Suburb extends LatLng {
  name: string
  postcode: string
  council: Council
  canopy: number
  canopyLevel: CanopyLevel
  heat: number
  band: HeatBand
  tall: number
  goal: number
  treesNeeded: number
  perYear: number
  rank: number
  summary: string
  population: number | null
  populationDensity: number | null
  seifaIrsdDecile: number | null
}

// One row in a search suggestion list: the place, its postcode, and the council on the right.
export interface SuburbSuggestion {
  name: string
  postcode: string | null
  meta: string
}

export type SuburbLookup =
  | { kind: 'empty' }
  | { kind: 'found'; suburb: Suburb }
  | { kind: 'outside'; query: string }
  | { kind: 'unknown'; query: string }

export interface SpotScoreParts {
  canopyGap: number
  heat: number
  density: number | null
  disadvantage: number | null
  demand: number
}

export interface SpotContext {
  canopy: number
  councilTarget: number
  targetYear: number
  uhiVsMedian: number
  tall15mPlus: number
  populationDensity: number | null
  seifaIrsdDecile: number | null
}

export interface Spot {
  id: string
  lat: number
  lng: number
  street: string | null
  suburb: string
  suburbKey: string
  council: string
  reports: number
  supports: number
  firstReportedAt: string
  lastReportedAt: string
  reasons: Record<string, number>
  score: number
  scoreParts: SpotScoreParts
  context: SpotContext
}

export type RequestChannel = 'dedicated_form' | 'general_enquiry_form' | 'phone_email_only'

// One council's published contact points, copied from its own site and dated.
export interface CouncilChannels {
  councilId: string
  requestChannel: RequestChannel
  requestUrl: string | null
  requestNote: string | null
  petitionEmail: string | null
  petitionFormUrl: string | null
  phone: string
  email: string | null
  verified: string
}

export interface Locality {
  name: string
  postcode: string | null
  councils: Council[]
}

export type CouncilLookup =
  | { kind: 'empty' }
  | { kind: 'found'; place: string; councils: Council[] }
  | { kind: 'unknown'; query: string }

// Epic 4: Grey-to-Green data built offline by engine2, plus the Nominatim result.
export interface GeocodeResult {
  lat: number
  lng: number
  displayName: string
}

export interface GreenArea {
  area: string
  bbox: [number, number, number, number]
  streetCount: number
}

export interface NeighbourhoodGreen {
  green_rate: number
  grade: number
  streets_considered: number
  radius_m: number
  area: string
}

export interface GreenStreet {
  osm_id: number
  name: string | null
  highway: string
  green_rate: number
  grade: number
  corridor_area_m2: number
  green_area_m2: number
}

export type GreenStreets = FeatureCollection<LineString, GreenStreet>
export type GreenLayers = FeatureCollection<MultiPolygon, { layer: 'canopy' | 'park'; area_m2: number }>

export interface ReportDraft {
  lat: number
  lng: number
  reason: string
  suburbKey: string
  createdAt: string
}
