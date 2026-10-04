import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson'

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
  region: string
  canopy: number
  heat: number
  tall: number
  goal: number
  goalYear: number
  goalBasis: GoalBasis
  goalSource: string
}

export interface Suburb extends LatLng {
  name: string
  postcode: string
  council: Council
  canopy: number
  canopyLevel: CanopyLevel
  heat: number
  // share of measured suburbs that were cooler in 2018, 0 to 1
  hotterThan: number
  band: HeatBand
  tall: number
  goal: number
  // null when the 2018 mapping has no usable figure for the suburb itself
  areaKm2: number | null
  treesNeeded: number | null
  // trees needed spread evenly over the years left to the council's target year
  perYear: number | null
  rank: number
  summary: string
  population: number | null
}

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
  // degrees C above nearby non-urban land on a 2018 summer morning, as the heat map measured it
  heat: number
  tall15mPlus: number
  // false where the 2018 mapping has no figure for the suburb and the council's stands in
  ownFigure: boolean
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

export interface GeocodeResult {
  lat: number
  lng: number
  displayName: string
}

export interface CanopyBlock {
  mb: string
  canopy: number
  cat: string
}

export type CanopyBlocks = FeatureCollection<Polygon | MultiPolygon, CanopyBlock>

export interface LandUseCover {
  cat: string
  canopy: number
  ids: string[]
}

export interface NeighbourhoodCanopy {
  canopy: number
  grade: number
  blocks: number
  landUse: LandUseCover[]
}

export interface ReportDraft {
  lat: number
  lng: number
  street: string | null
  reason: string
  suburbKey: string
}

export type GardenSpace = 'bed' | 'plot' | 'pots'

export interface PlantRequest {
  space: GardenSpace
  nearServiceLines: boolean
  underPowerLines: boolean
  description: string
}

export interface PlantSuggestion {
  id: string
  commonName: string
  scientificName: string
  matureSize: string
  lightAndSoil: string
  wildlife: string
  reason: string
  plantingWindow: string
  source: string
  sourceUrl: string
}
