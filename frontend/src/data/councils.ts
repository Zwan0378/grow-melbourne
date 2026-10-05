import type { Council, GoalBasis, HeatBand } from '@/types'

// name, region, canopy %, heat, tall %, goal %, goal year, goal basis, goal source, area km2 covered by the 2018 data (kept for reference, not read)
const COUNCIL_ROWS: ReadonlyArray<
  readonly [string, string, number, number, number, number, number, GoalBasis, string, number]
> = [
  ['Nillumbik', 'Northern', 30.4, -3.2, 6.6, 22.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 432.48],
  ['Yarra Ranges', 'Eastern', 29.9, -4.8, 13.3, 29.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 884.85],
  ['Manningham', 'Eastern', 27.8, -1.6, 6.6, 29.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 112.95],
  ['Cardinia', 'Southern', 21.5, -2.4, 8.8, 26.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 640.76],
  ['Mornington Peninsula', 'Southern', 21.1, -4.7, 4.2, 26.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 723.47],
  ['Maroondah', 'Eastern', 20.9, -1.2, 4.1, 29.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 61.37],
  ['Banyule', 'Northern', 20.8, -0.0, 3.8, 30.0, 2050, 'council', 'https://shaping.banyule.vic.gov.au/UrbanForest', 62.55],
  ['Boroondara', 'Inner South East', 20.6, -0.6, 2.1, 30.0, 2040, 'council', 'https://www.boroondara.vic.gov.au/services/environment-and-sustainability/trees/tree-canopy-strategy', 60.12],
  ['Stonnington', 'Inner South East', 19.0, -0.4, 1.5, 27.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 25.61],
  ['Whitehorse', 'Eastern', 18.4, -0.2, 2.3, 27.0, 2031, 'council', 'https://www.whitehorse.vic.gov.au/sites/whitehorse.vic.gov.au/files/assets/documents/Whitehorse-urban-forest-strategy.pdf', 64.24],
  ['Knox', 'Eastern', 18.0, -1.6, 4.0, 29.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 113.8],
  ['Frankston', 'Southern', 17.1, -0.6, 1.4, 26.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 129.49],
  ['Bayside', 'Inner South East', 16.4, -0.5, 1.1, 30.0, 2040, 'council', 'https://www.bayside.vic.gov.au/sites/default/files/2022-03/Final%20Urban%20Forest%20Strategy%202022.pdf', 37.18],
  ['Yarra', 'Inner', 14.8, -0.2, 2.3, 21.0, 2040, 'council', 'https://www.yarracity.vic.gov.au/sites/default/files/2024-05/urban-forest-strategy.pdf', 19.5],
  ['Monash', 'Eastern', 14.2, 0.3, 1.5, 29.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 81.42],
  ['Port Phillip', 'Inner', 13.5, -0.9, 1.1, 23.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 20.57],
  ['Glen Eira', 'Inner South East', 12.5, 0.7, 0.5, 22.0, 2040, 'council', 'https://www.gleneira.vic.gov.au/media/9301/glen-eira-urban-forest-strategy.pdf', 38.64],
  ['Darebin', 'Northern', 12.5, 0.5, 1.1, 22.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 53.37],
  ['Melbourne', 'Inner', 11.0, -0.3, 2.1, 23.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 37.29],
  ['Merri-bek', 'Northern', 10.2, 1.3, 0.7, 29.0, 2050, 'council', 'https://www.merri-bek.vic.gov.au/globalassets/website-merri-bek/special-blocks/accordions/living-merri-bek/environment/urban-forest-strategy-2017.pdf', 50.89],
  ['Casey', 'Southern', 10.2, 0.9, 1.2, 26.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 409.11],
  ['Whittlesea', 'Northern', 10.2, -0.1, 1.9, 23.0, 2040, 'council', 'https://www.whittlesea.vic.gov.au/About-us/Council/Plans-strategies-and-policies/Greening-Whittlesea-City-Forest-Strategy-2020-2040', 411.69],
  ['Moonee Valley', 'Western', 9.9, 1.9, 0.6, 14.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 43.12],
  ['Kingston', 'Southern', 9.5, 1.1, 0.8, 26.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 91.31],
  ['Maribyrnong', 'Western', 8.4, 1.7, 0.4, 14.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 31.28],
  ['Greater Dandenong', 'Southern', 6.6, 0.8, 0.8, 26.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 129.43],
  ['Brimbank', 'Western', 6.0, 2.6, 0.5, 30.0, 2046, 'council', 'https://www.brimbank.vic.gov.au/about-council/how-we-work/policies-plans-and-strategies/strategies/urban-forest-strategy', 123.32],
  ['Hobsons Bay', 'Western', 6.0, -0.0, 0.3, 30.0, 2040, 'council', 'https://participate.hobsonsbay.vic.gov.au/urban-forest-strategy', 64.13],
  ['Hume', 'Northern', 5.3, 1.4, 0.6, 22.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 498.56],
  ['Melton', 'Western', 3.7, 2.8, 0.3, 14.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 500.3],
  ['Wyndham', 'Western', 2.6, -0.4, 0.2, 14.0, 2040, 'region', 'Living Melbourne 2019, Table 2, p.50', 416.96],
]

export const METRO = { canopy: 16.4, tall: 4.5 } as const

// coolest quarter of measured suburbs first
export const HEAT_BANDS: readonly HeatBand[] = ['Low', 'Moderate', 'High', 'Very high']

// which quarter of the 2018 ranking a suburb falls in, from its share of cooler suburbs
export function heatBand(hotterThan: number): HeatBand {
  return HEAT_BANDS[Math.min(3, Math.floor(hotterThan * 4))]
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
  ([name, region, canopy, heat, tall, goal, goalYear, goalBasis, goalSource]) => ({
    id: name.toLowerCase().replace(/[^a-z]+/g, '-'),
    name,
    region,
    canopy,
    heat,
    tall,
    goal,
    goalYear,
    goalBasis,
    goalSource,
  }),
)

