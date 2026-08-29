export type HeatBand = 'Very high' | 'High' | 'Moderate' | 'Low'

export type Priority = 'High' | 'Medium' | 'Low'

export type RequestStatus = 'Submitted' | 'Under review' | 'Approved' | 'Completed'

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

export interface Suburb {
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
}

export interface MapSuburb extends LatLng {
  id: string
  name: string
  postcode: string
  council: string
  region: string
  canopy: number
  heat: number
  band: HeatBand
  shade: number
  goal: number
  projected: number
  approvedProjects: number
  treesApproved: number
  summary: string
}

interface MapItemBase extends LatLng {
  id: string
  title: string
  street: string
  suburb: string
  priority: Priority
}

export interface PlantingEvent extends MapItemBase {
  kind: 'event'
  date: string
  time: string
  organiser: string
  spots: number
  taken: number
  species: string
  note: string
}

export interface ResidentRequest extends MapItemBase {
  kind: 'request'
  status: RequestStatus
  support: number
  reported: string
  description: string
}

export type MapItem = PlantingEvent | ResidentRequest

export type SuburbLookup =
  | { kind: 'empty' }
  | { kind: 'found'; suburb: Suburb; siblings: Suburb[] }
  | { kind: 'outside'; query: string }
  | { kind: 'unknown'; query: string }
