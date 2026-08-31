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
  seifaIrsdPercentile: number | null
}

export type SuburbLookup =
  | { kind: 'empty' }
  | { kind: 'found'; suburb: Suburb; siblings: Suburb[] }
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

export interface SpotDetail extends Spot {
  descriptions: { text: string; at: string }[]
}

export interface ReportDraft {
  lat: number
  lng: number
  reason: string
  description: string
  suburbKey: string
  createdAt: string
}
