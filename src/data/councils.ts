import type { Council, HeatBand } from '@/types'

const COUNCIL_CANOPY: ReadonlyArray<readonly [string, string, number]> = [
  ['Nillumbik', 'Northern', 30.4],
  ['Yarra Ranges', 'Eastern', 30.0],
  ['Manningham', 'Eastern', 27.8],
  ['Mornington Peninsula', 'Southern', 21.1],
  ['Maroondah', 'Eastern', 20.9],
  ['Banyule', 'Northern', 20.8],
  ['Boroondara', 'Inner South East', 20.6],
  ['Cardinia', 'Southern', 19.5],
  ['Stonnington', 'Inner South East', 19.0],
  ['Whitehorse', 'Eastern', 18.4],
  ['Knox', 'Eastern', 18.0],
  ['Frankston', 'Southern', 17.2],
  ['Bayside', 'Inner South East', 16.4],
  ['Yarra', 'Inner', 14.8],
  ['Monash', 'Eastern', 14.2],
  ['Port Phillip', 'Inner', 13.5],
  ['Glen Eira', 'Inner South East', 12.5],
  ['Darebin', 'Northern', 12.5],
  ['Melbourne', 'Inner', 11.0],
  ['Merri-bek', 'Northern', 10.2],
  ['Casey', 'Southern', 10.2],
  ['Whittlesea', 'Northern', 10.0],
  ['Moonee Valley', 'Western', 9.9],
  ['Kingston', 'Southern', 9.5],
  ['Maribyrnong', 'Western', 8.4],
  ['Greater Dandenong', 'Southern', 6.6],
  ['Brimbank', 'Western', 6.0],
  ['Hobsons Bay', 'Western', 6.0],
  ['Hume', 'Northern', 5.3],
  ['Melton', 'Western', 3.7],
  ['Wyndham', 'Western', 2.4],
]

const FORMER_NAMES: Record<string, string> = {
  'Merri-bek': 'Moreland',
}

export const METRO = { canopy: 15, shade: 34 } as const

export const COMMUNITY_GOAL = 25

export function heatBand(heat: number): HeatBand {
  if (heat >= 2.5) return 'Very high'
  if (heat >= 1) return 'High'
  if (heat >= 0) return 'Moderate'
  return 'Low'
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

const RANKED = [...COUNCIL_CANOPY].sort((a, b) => b[2] - a[2])

export const COUNCILS: Council[] = RANKED.map(([name, region, canopy], index) => {
  const rank = index + 1

  return {
    id: name.toLowerCase().replace(/[^a-z]+/g, '-'),
    name,
    formerName: FORMER_NAMES[name],
    region,
    canopy,
    approvedProjects: 4 + (rank % 7),
    treesApproved: 260 + (rank % 9) * 70,
  }
})

export const DATA_NOTES = {
  canopy:
    'Tree canopy: Victorian Department of Transport and Planning, Melbourne Urban Vegetation Cover, 2018 capture. Mesh block polygons intersected with the ABS Suburbs and Localities 2021 boundaries and area weighted, giving each suburb its own measured figure.',
  metro:
    'Metropolitan average: Living Melbourne, Our Metropolitan Urban Forest, 2019, based on 2017 to 2018 imagery across the metropolitan councils.',
  derived:
    'Heat exposure and footpath shade are placeholders for this iteration. Both are shaped from the canopy figure, not measured, and are replaced once the mesh block urban heat layer is aggregated.',
  goal: `Community canopy goal: a single illustrative ${COMMUNITY_GOAL} per cent target stands in for each council's own published goal until those are transcribed from the urban forest strategies. Approved project counts are illustrative.`,
} as const
