// The 31 councils, their canopy targets, and the source notes.
import type { Council, GoalBasis, HeatBand } from '@/types'

const COUNCIL_ROWS: ReadonlyArray<
  readonly [string, string, number, number, number, number, number, GoalBasis, string, number, number]
> = [
  ['Nillumbik', 'Northern', 30.4, -3.2, 6.6, 22.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.52', 121563, 8683],
  ['Yarra Ranges', 'Eastern', 29.9, -4.8, 13.3, 29.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.52', 671229, 47946],
  ['Manningham', 'Eastern', 27.8, -1.6, 6.6, 29.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.52', 72380, 5170],
  ['Cardinia', 'Southern', 21.5, -2.4, 8.8, 26.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.52', 939354, 67094],
  ['Mornington Peninsula', 'Southern', 21.1, -4.7, 4.2, 26.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.52', 613271, 43807],
  ['Maroondah', 'Eastern', 20.9, -1.2, 4.1, 29.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.52', 67420, 4814],
  ['Banyule', 'Northern', 20.8, -0.0, 3.8, 30.0, 2050, 'council', 'https://shaping.banyule.vic.gov.au/UrbanForest', 74566, 5326],
  ['Boroondara', 'Inner South East', 20.6, -0.6, 2.1, 30.0, 2040, 'council', 'https://www.boroondara.vic.gov.au/services/environment-and-sustainability/trees/tree-canopy-strategy', 85004, 6070],
  ['Stonnington', 'Inner South East', 19.0, -0.4, 1.5, 27.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.52', 26531, 1894],
  ['Whitehorse', 'Eastern', 18.4, -0.2, 2.3, 27.0, 2031, 'council', 'https://www.whitehorse.vic.gov.au/sites/whitehorse.vic.gov.au/files/assets/documents/Whitehorse-urban-forest-strategy.pdf', 78147, 5581],
  ['Knox', 'Eastern', 18.0, -1.6, 4.0, 29.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.52', 182940, 13067],
  ['Frankston', 'Southern', 17.1, -0.6, 1.4, 26.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.52', 162758, 11625],
  ['Bayside', 'Inner South East', 16.4, -0.5, 1.1, 25.0, 2030, 'council', 'https://www.bayside.vic.gov.au/sites/default/files/2022-03/Final%20Urban%20Forest%20Strategy%202022.pdf', 43541, 3109],
  ['Yarra', 'Inner', 14.8, -0.2, 2.3, 21.0, 2040, 'council', 'https://www.yarracity.vic.gov.au/services/cleaning-and-maintenance/trees', 20391, 1456],
  ['Monash', 'Eastern', 14.2, 0.3, 1.5, 29.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.52', 175018, 12500],
  ['Port Phillip', 'Inner', 13.5, -0.9, 1.1, 30.0, 2040, 'council', 'https://www.portphillip.vic.gov.au/media/mufmnqpf/11-2-att-1-urban-forest-strategy-2040-background-and-benchmarking-report.pdf', 33250, 2376],
  ['Glen Eira', 'Inner South East', 12.5, 0.7, 0.5, 22.0, 2040, 'council', 'https://www.gleneira.vic.gov.au/media/9301/glen-eira-urban-forest-strategy.pdf', 50603, 3613],
  ['Darebin', 'Northern', 12.5, 0.5, 1.1, 22.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.52', 71204, 5087],
  ['Melbourne', 'Inner', 11.0, -0.3, 2.1, 40.0, 2040, 'council', 'https://www.melbourne.vic.gov.au/urban-forest-strategy', 174654, 12475],
  ['Merri-bek', 'Northern', 10.2, 1.3, 0.7, 29.0, 2050, 'council', 'https://conversations.merri-bek.vic.gov.au/our-urban-forest/urban-forest-strategy-update-2022', 133881, 9563],
  ['Casey', 'Southern', 10.2, 0.9, 1.2, 26.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.52', 905727, 64694],
  ['Whittlesea', 'Northern', 10.2, -0.1, 1.9, 23.0, 2040, 'council', 'https://www.whittlesea.vic.gov.au/about-us/news-publications/plans-strategies-and-policies/greening-whittlesea-city-forest-strategy-2020-2040/', 664934, 47495],
  ['Moonee Valley', 'Western', 9.9, 1.9, 0.6, 14.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.52', 28476, 2035],
  ['Kingston', 'Southern', 9.5, 1.1, 0.8, 26.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.52', 206052, 14717],
  ['Maribyrnong', 'Western', 8.4, 1.7, 0.4, 14.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.52', 24633, 1760],
  ['Greater Dandenong', 'Southern', 6.6, 0.8, 0.8, 26.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.52', 362335, 25881],
  ['Brimbank', 'Western', 6.0, 2.6, 0.5, 30.0, 2046, 'council', 'https://www.brimbank.vic.gov.au/about-council/how-we-work/policies-plans-and-strategies/strategies/urban-forest-strategy', 411013, 29358],
  ['Hobsons Bay', 'Western', 6.0, -0.0, 0.3, 30.0, 2040, 'council', 'https://participate.hobsonsbay.vic.gov.au/urban-forest-strategy', 215428, 15388],
  ['Hume', 'Northern', 5.3, 1.4, 0.6, 22.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.52', 1131315, 80808],
  ['Melton', 'Western', 3.7, 2.8, 0.3, 14.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.52', 887543, 63394],
  ['Wyndham', 'Western', 2.6, -0.4, 0.2, 14.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.52', 523956, 37424],
]

const FORMER_NAMES: Record<string, string> = {
  'Merri-bek': 'Moreland',
}

export const METRO = { canopy: 16.4, tall: 4.5 } as const

// Heat bands, coldest first. The legend and heatBand() both read from here.
export const HEAT_BANDS: ReadonlyArray<{ band: HeatBand; min: number }> = [
  { band: 'Low', min: -Infinity },
  { band: 'Moderate', min: -0.8 },
  { band: 'High', min: 0.8 },
  { band: 'Very high', min: 2 },
]

export function heatBand(heat: number): HeatBand {
  return [...HEAT_BANDS].reverse().find((b) => heat >= b.min)?.band ?? 'Low'
}

export function bandColour(band: HeatBand): string {
  switch (band) {
    case 'Very high':
      return '#B03E32'
    case 'High':
      return '#A8461B'
    case 'Moderate':
      return '#8A7A2E'
    case 'Low':
      return '#17784A'
  }
}

const RANKED = [...COUNCIL_ROWS].sort((a, b) => b[2] - a[2])

export const COUNCILS: Council[] = RANKED.map(
  ([name, region, canopy, heat, tall, goal, goalYear, goalBasis, goalSource, trees, perYear]) => ({
    id: name.toLowerCase().replace(/[^a-z]+/g, '-'),
    name,
    formerName: FORMER_NAMES[name],
    region,
    canopy,
    heat,
    tall,
    goal,
    goalYear,
    goalBasis,
    goalSource,
    trees,
    perYear,
  }),
)

export const DATA_NOTES = {
  canopy:
    'Tree canopy: Victorian Department of Transport and Planning, Melbourne Urban Vegetation Cover, 2018 capture. Mesh block polygons intersected with the ABS Suburbs and Localities 2021 boundaries and area weighted, giving each suburb its own measured figure.',
  heat:
    'Heat exposure: mean urban heat island for the same mesh blocks (UHI18_M, degrees above a non-urban vegetated baseline), area weighted per suburb and shown against the median Melbourne suburb of 7.9 degrees.',
  tall:
    'Tall tree cover: per cent of the area under trees taller than 15 metres, from the same 2018 capture. Tall trees are the ones that cast usable shade on a street.',
  metro:
    'Metropolitan average: 16.4 per cent, computed from the same mesh block layer across metropolitan Melbourne, so the suburb, council and city bars are one measurement. Living Melbourne, Our Metropolitan Urban Forest, 2019 publishes 15.3 per cent from different imagery.',
  goal:
    'Canopy target: the council\'s own published urban forest target where one exists, otherwise the regional target from Living Melbourne, Our Metropolitan Urban Forest, 2019, Table 2. Tree counts convert the remaining canopy gap at 50 square metres of mature crown per tree, assuming 70 per cent of the new canopy comes from new planting.',
} as const
