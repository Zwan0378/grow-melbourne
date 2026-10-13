import { COUNCILS, METRO } from '@/data/councils'
import { CROWN_M2, MEASURED_COUNT, PUBLIC_SHARE, THIS_YEAR } from '@/data/suburbs'
import type { Suburb } from '@/types'

// the numbered notes behind every figure on the home page; the long form is the Data and methods page
export interface Note {
  n: number
  title: string
  // one or two plain sentences for the popover, written for the suburb on screen
  short: (suburb: Suburb) => string
}

export const CROWN_RANGE_M2 = [30, 80] as const

export interface Dataset {
  title: string
  publisher: string
  year: number
  href: string
  licence?: string
}

export const VEGETATION_2018: Dataset = {
  title: 'Metropolitan Melbourne Urban Heat Islands and Urban Vegetation 2018',
  publisher: 'Victorian Department of Transport and Planning, via DataVic',
  year: 2018,
  href: 'https://discover.data.vic.gov.au/dataset/metropolitan-melbourne-urban-heat-islands-and-urban-vegetation-2018',
  licence: 'CC BY 4.0',
}

export const HEAT_REPORT: Dataset = {
  title: 'Urban Heat Island and Heat Vulnerability Index 2018 report',
  publisher: 'Planning Victoria',
  year: 2019,
  href: 'https://www.planning.vic.gov.au/__data/assets/pdf_file/0032/655826/UHI-and-HVI2018_Report_v1.pdf',
}

export const HEAT_ANALYSIS: Dataset = {
  title: "Melbourne's vegetation, heat and land use data",
  publisher: 'Planning Victoria',
  year: 2018,
  href: 'https://www.planning.vic.gov.au/guides-and-resources/Data-spatial-and-insights/melbournes-vegetation-heat-and-land-use-data',
}

export const SUBURB_BOUNDARIES: Dataset = {
  title: 'Suburbs and Localities 2021',
  publisher: 'Australian Bureau of Statistics',
  year: 2021,
  href: 'https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs/edition-3-july-2021-june-2026/access-and-downloads/digital-boundary-files',
  licence: 'CC BY 4.0',
}

export const LIVING_MELBOURNE: Dataset = {
  title: 'Living Melbourne: Our Metropolitan Urban Forest',
  publisher: 'Resilient Melbourne and The Nature Conservancy',
  year: 2019,
  href: 'https://livingmelbourne.org.au/wp-content/uploads/2022/10/Strategy_online.pdf',
}

export const CANOPY_STANDARD: Dataset = {
  title: 'Minimum Standards for Canopy Tree Provision',
  publisher: 'Maroondah City Council',
  year: 2020,
  href: 'https://www.maroondah.vic.gov.au/files/assets/public/v/1/documents/development/planning/maroondah-minimum-standards-for-canopy-tree-provision-june-2020-public.pdf',
}

export const DATASETS = [VEGETATION_2018, HEAT_REPORT, HEAT_ANALYSIS, SUBURB_BOUNDARIES, LIVING_MELBOURNE] as const

// councils whose own target covers public land only, so the regional target stands in for the whole suburb
export const PUBLIC_LAND_TARGETS: Record<string, { goal: number; href: string }> = {
  melbourne: { goal: 40, href: 'https://www.melbourne.vic.gov.au/urban-forest-strategy' },
  'port-phillip': {
    goal: 30,
    href: 'https://www.portphillip.vic.gov.au/media/mufmnqpf/11-2-att-1-urban-forest-strategy-2040-background-and-benchmarking-report.pdf',
  },
}

const NOTES: readonly Note[] = [
  {
    n: 1,
    title: 'Tree canopy',
    short: () =>
      'The share of land under tree leaves in 2018, mapped from aerial imagery by the Victorian Government. Trees shorter than 3 metres are not counted.',
  },
  {
    n: 2,
    title: 'Heat exposure',
    short: (s) =>
      `How hot the surfaces of ${measured(s)} were on a summer day in 2018 compared with other Melbourne suburbs, from thermal imagery. It was ${heatComparison(s)} of the ${MEASURED_COUNT} suburbs measured.${councilNote(s)}`,
  },
  {
    n: 3,
    title: 'Trees over 15 metres',
    short: (s) =>
      `The share of ${measured(s)} under trees taller than 15 metres in 2018, from the same mapping. The imagery sorts trees by height, so this is the tallest group only.${councilNote(s)}`,
  },
  {
    n: 4,
    title: 'Melbourne average',
    short: () =>
      `${METRO.canopy}% is the total tree canopy of the ${COUNCILS.length} metropolitan councils divided by their total land area, from the same 2018 mapping. Large councils count for more than small ones.`,
  },
  {
    n: 5,
    title: 'Rank',
    short: (s) =>
      `${s.name} is number ${s.rank} of the ${MEASURED_COUNT} suburbs that have their own 2018 canopy figure. Number 1 has the most canopy.`,
  },
  {
    n: 6,
    title: 'Canopy target',
    short: (s) => {
      const c = s.council
      const own = PUBLIC_LAND_TARGETS[c.id]
      if (c.goalBasis === 'council') return `The City of ${c.name} publishes its own ${s.goal}% canopy target for ${c.goalYear}, for the whole municipality.`
      return `${own ? `The City of ${c.name}'s own ${own.goal}% target covers public land only` : `The City of ${c.name} has no published canopy target`}, so the ${s.goal}% target that Living Melbourne (2019) set for the ${c.region.toLowerCase()} region stands in.`
    },
  },
  {
    n: 7,
    title: 'Trees needed',
    short: (s) =>
      `The trees to plant on streets and parks to close ${s.name}'s canopy gap: the extra canopy area, ${PUBLIC_SHARE * 100}% of it on public land as Living Melbourne plans, at ${CROWN_M2} square metres per mature tree. The ${CROWN_M2} is an assumption, so treat the count as a sense of scale.`,
  },
  {
    n: 8,
    title: 'Planting pace',
    short: (s) =>
      `${s.perYear!.toLocaleString()} trees a year is ${s.treesNeeded!.toLocaleString()} trees spread evenly from ${THIS_YEAR} to ${s.council.goalYear}. It is not how fast the council actually plants.`,
  },
]

export function note(n: number): Note {
  return NOTES[n - 1]
}

// a cooler suburb is compared with the ones hotter than it, a hot suburb with the ones cooler, so the figure matches its band
export function heatComparison(suburb: Suburb): string {
  const hotter = Math.round(suburb.hotterThan * 100)
  return suburb.band === 'Low' || suburb.band === 'Moderate' ? `cooler than ${100 - hotter}%` : `hotter than ${hotter}%`
}

// whose figure it is: the suburb's own, or the whole council's when the mapping has none for the suburb
export function measured(suburb: Suburb): string {
  return suburb.canopyLevel === 'suburb' ? suburb.name : `the City of ${suburb.council.name}`
}

export function councilNote(suburb: Suburb): string {
  return suburb.canopyLevel === 'suburb' ? '' : ` The 2018 mapping has no separate figure for ${suburb.name}.`
}
