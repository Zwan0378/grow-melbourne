import type { GardenSpace } from '@/types'

export type PlantMethod = 'ground' | 'pot'
export type PlantStep = 'what' | 'when' | 'how' | 'council' | 'guide'

export const STEPS: readonly { id: 'what' | 'when' | 'how'; num: string; title: string; sub: string }[] = [
  { id: 'what', num: '1', title: 'What to plant', sub: 'Plants picked for your space' },
  { id: 'when', num: '2', title: 'When to plant', sub: "Melbourne's planting window" },
  { id: 'how', num: '3', title: 'How to plant', sub: 'Safe steps for the ground or a pot' },
]

// the two hotspots that sit outside the three steps
export const EXTRAS: readonly { id: 'guide' | 'council'; title: string; sub: string }[] = [
  { id: 'guide', title: 'Planting guides', sub: 'PDFs to download' },
  { id: 'council', title: 'Ask your council', sub: 'For a tree on your nature strip' },
]

export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const

export const SPACES: readonly { id: GardenSpace; title: string; sub: string }[] = [
  { id: 'bed', title: 'Garden bed', sub: 'Room to dig' },
  { id: 'plot', title: 'Small or narrow plot', sub: 'Along a fence, path or wall' },
  { id: 'pots', title: 'Pots only', sub: 'Balcony, courtyard or rental home' },
]


export type Season = 'summer' | 'autumn' | 'winter' | 'spring'

// December to February is summer; the planting window runs from autumn to the end of spring
export const seasonOf = (month: number): Season =>
  month === 12 || month <= 2 ? 'summer' : month <= 5 ? 'autumn' : month <= 8 ? 'winter' : 'spring'

// what to expect from planting in each season, and how to give the plant its best chance
export const SEASONS: Record<Season, { title: string; months: string; verdict: string; hard: boolean; advice: readonly string[] }> = {
  autumn: {
    title: 'Autumn',
    months: 'March to May',
    verdict: 'The best time to plant',
    hard: false,
    advice: [
      'The soil is still warm, the rain is coming and the heat has gone, so roots settle in before next summer.',
      'Water in well on the day, then mulch to hold the moisture.',
      'Earlier is better: every extra week of autumn is a week more of root growth.',
    ],
  },
  winter: {
    title: 'Winter',
    months: 'June to August',
    verdict: 'A good time to plant',
    hard: false,
    advice: [
      'Little grows above ground, but roots keep settling into the cool, wet soil.',
      'Keep frost-tender plants in a pot until spring.',
      'Dig on a dry day; wet soil packs down and drowns new roots.',
    ],
  },
  spring: {
    title: 'Spring',
    months: 'September to November',
    verdict: 'A good time to plant',
    hard: false,
    advice: [
      'Plants take off now, but summer is close: the earlier you plant, the better they cope with it.',
      'Water deeply through the first summer; new roots dry out fast.',
      'From November, a pot you can move into shade is the safer choice.',
    ],
  },
  summer: {
    title: 'Summer',
    months: 'December to February',
    verdict: 'Plant only if you must',
    hard: true,
    advice: [
      'Young plants are most likely to die now: their roots cannot keep up with days above 30 °C, and the soil dries out in a day.',
      'If you must, plant in the evening, soak the hole first, mulch thickly and shade the plant on hot days.',
      'Water every day or two for the first few weeks, and every day in a heatwave.',
      'Or keep it in a pot in the shade and plant it out in autumn.',
    ],
  },
}

export interface HowStep {
  title: string
  text: string
  source?: string
  link?: { label: string; href: string }
}

// each step is acted out in the garden as the reader moves through it
export const HOW_TO: Record<PlantMethod, readonly HowStep[]> = {
  ground: [
    {
      title: 'Check before you dig',
      text: 'Ask Before You Dig Australia where pipes and cables run, and keep a new tree at least a metre clear of them.',
      source: 'Before You Dig Australia · Energy Safe Victoria',
      link: { label: 'Lodge a free enquiry', href: 'https://www.byda.com.au' },
    },
    {
      title: 'Dig the hole',
      text: 'Two to three times as wide as the root ball, and no deeper. The ball should sit on firm soil that has not been dug.',
    },
    {
      title: 'Check the roots',
      text: 'Slide the plant out of its pot. Find the root flare, where the trunk widens into roots, and tease out any roots circling the ball.',
    },
    {
      title: 'Set the depth',
      text: 'Stand it in the hole with the root flare level with the ground. Planted too deep, a tree can rot at the base of the trunk.',
    },
    {
      title: 'Backfill and water in',
      text: 'Fill the hole with the soil you dug out and firm it gently. Water slowly and deeply so the soil settles round the roots.',
    },
    { title: 'Mulch', text: 'Spread mulch 5 to 7.5 cm deep in a wide ring, and keep it clear of the trunk.' },
    {
      title: 'Stake only if needed',
      text: 'A tree that stands on its own grows a stronger trunk. If it needs support, use two stakes outside the root ball and soft, loose ties.',
    },
    {
      title: 'All planted',
      text: 'Water deeply once or twice a week through the first summer, and loosen the ties as the trunk thickens.',
    },
  ],
  pot: [
    { title: 'Choose the pot', text: 'About 45 cm across, with drainage holes and pot feet so water can run out underneath.' },
    { title: 'Add potting mix', text: 'Use a quality potting mix and stop a few centimetres below the rim, so there is room to water.' },
    {
      title: 'Plant it',
      text: 'Slide the plant out of its pot, loosen any circling roots and set it with the root flare just above the mix.',
    },
    {
      title: 'Water until it drains',
      text: 'Water until it runs out of the bottom, then empty the saucer so the roots never sit in water.',
    },
    { title: 'Set it up for the weather', text: 'Move it away from hot walls and out of strong wind, into the light the plant needs.' },
  ],
}

// PDFs kept in public/downloads; each row here becomes a card in the guides panel
export const GUIDES: readonly { file: string; title: string }[] = [
  { file: '01_Melbourne_Ground_Planting_Guide.pdf', title: 'Planting trees in the ground' },
  { file: '02_Melbourne_Container_Tree_Guide.pdf', title: 'Growing trees in pots' },
  { file: '03_Melbourne_Garden_First_Aid.pdf', title: 'Garden first aid' },
]

// shown in full when the reader opens the disclaimer under the guides
export const DISCLAIMER: readonly string[] = [
  'These guides give general information about planting and caring for trees at home in Melbourne. They are not professional, medical or legal advice.',
  "Every garden, tree and situation is different. Check your council's rules and permits before you plant, prune or remove a tree, and check for underground services through Before You Dig Australia before you dig. Use a qualified arborist for large trees, work at height and anything near power lines.",
  "The first aid guide does not replace first aid training. In an emergency, call 000 and follow the dispatcher's instructions.",
  'The guides are based on the public sources listed in each PDF, checked on 1 October 2026. Rules and advice can change, so check the original source before you rely on it.',
  'Grow Melbourne is a student project and is not affiliated with any council or with the organisations cited. We accept no responsibility for any loss, damage or injury that results from using these guides.',
]

// how often a new plant is watered while it settles in, by days since planting; pots dry out faster than the ground
export interface CarePhase {
  until: number
  title: string
  every: { ground: number; pot: number }
  amount: { ground: string; pot: string }
}

export const CARE: readonly CarePhase[] = [
  {
    until: 14,
    title: 'Just planted',
    every: { ground: 2, pot: 1 },
    amount: { ground: 'A full watering can', pot: 'Until it runs out of the bottom' },
  },
  {
    until: 90,
    title: 'Settling in',
    every: { ground: 3, pot: 2 },
    amount: { ground: 'A full watering can', pot: 'Until it runs out of the bottom' },
  },
  {
    until: 365,
    title: 'First year',
    every: { ground: 7, pot: 3 },
    amount: { ground: 'Two cans, slowly, so it soaks in', pot: 'Until it runs out of the bottom' },
  },
  {
    until: Infinity,
    title: 'Established',
    every: { ground: 30, pot: 7 },
    amount: { ground: 'Two cans in hot, dry weeks', pot: 'Until it runs out of the bottom' },
  },
]

// outside the warm months the ground stays wet for longer, so waterings in the ground stretch out
export const CARE_WARM_MONTHS = [10, 11, 12, 1, 2, 3] as const
export const CARE_SOURCE = 'Planting trees in the ground and Growing trees in pots, the guides under Planting guides'

// a plant that was just put in is drawn small and fills out over its first year
export const stageOf = (days: number) => (days < 14 ? 0 : days < 90 ? 1 : days < 365 ? 2 : 3)

// two jobs that come up once a plant in the ground has settled in: the stakes come off, and the mulch is topped up each spring
export const CARE_EXTRAS: readonly { text: string; afterDays?: number; month?: number }[] = [
  { afterDays: 365, text: 'Loosen or take off the stakes and ties: a tree that stands on its own grows a stronger trunk.' },
  { month: 9, text: 'Top up the mulch to 5 to 7 cm in a wide ring, kept clear of the trunk.' },
]
// rain that counts as a watering, and the heat that brings one forward
export const RAIN_ENOUGH_MM = 10
export const HOT_DAY_C = 32
