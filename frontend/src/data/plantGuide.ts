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

export const spaceName = (space: GardenSpace) => SPACES.find((s) => s.id === space)!.title

// December to February is summer; the window runs from autumn to the end of spring
export const isSummer = (month: number) => month === 12 || month <= 2

export function monthStatus(month: number): { kind: 'in' | 'late' | 'out'; heading: string; text: string } {
  if (isSummer(month)) return { kind: 'out', heading: 'Summer', text: 'Avoid planting now. Wait for autumn.' }
  if (month === 11)
    return {
      kind: 'late',
      heading: 'Late in the window',
      text: 'Summer is close. Plant in a pot now and move it into the ground next autumn.',
    }
  return { kind: 'in', heading: 'A good month to plant', text: `${MONTHS[month - 1]} is inside Melbourne's planting window.` }
}

interface HowStep {
  title: string
  text?: string
  source?: string
}

const WATER: HowStep = { title: 'Water', text: 'Water deeply after planting, and keep watering through the first summer.' }

export const HOW_TO: Record<PlantMethod, readonly HowStep[]> = {
  ground: [
    {
      title: 'Check before you dig',
      text: 'Look for underground pipes and cables, and overhead lines, before you start.',
      source: 'Before You Dig Australia, a free service',
    },
    { title: 'Keep 1 metre clear', text: 'Plant new trees at least 1 metre from service lines.', source: 'Energy Safe Victoria' },
    { title: 'Dig and plant', text: 'Dig the hole and plant at the right depth.' },
    { title: 'Mulch', text: 'Spread mulch around the new plant.' },
    WATER,
  ],
  pot: [
    {
      title: 'Choose the pot',
      text: '2–5 cm wider than the root ball. For shrubs or small trees: 40–50 cm across, 30–40 litres, at least 40 cm deep, with holes that drain.',
    },
    { title: 'Use free-draining potting mix' },
    { title: 'Place it for the light', text: 'Put the pot where the plant gets the light it needs.' },
    WATER,
    { title: 'Repot as it grows' },
  ],
}

// PDFs kept in public/downloads; each row here becomes a card in the guides panel
export const GUIDES: readonly { file: string; title: string; text: string }[] = [
  {
    file: '01_Melbourne_Ground_Planting_Guide.pdf',
    title: 'Planting trees in the ground',
    text: 'Site selection, planting depth, watering, mulching and routine care.',
  },
  {
    file: '02_Melbourne_Container_Tree_Guide.pdf',
    title: 'Growing trees in pots',
    text: 'Tree selection, potting mix, drainage, watering, feeding and repotting.',
  },
  {
    file: '03_Melbourne_Tree_and_Garden_Emergencies.pdf',
    title: 'Tree & garden emergencies',
    text: 'Dangerous trees, storms, CPR, injuries, heat illness, bites and severe allergy.',
  },
]

// shown in full when the reader opens the disclaimer under the guides
export const DISCLAIMER: readonly string[] = [
  'These guides give general information about planting and caring for trees at home in Melbourne. They are not professional, medical or legal advice.',
  "Every garden, tree and situation is different. Check your council's rules and permits before you plant, prune or remove a tree, and check for underground services through Before You Dig Australia before you dig. Use a qualified arborist for large trees, work at height and anything near power lines.",
  "The emergency guide does not replace first aid training. In an emergency, call 000 and follow the dispatcher's instructions.",
  'The guides are based on the public sources listed in each PDF, checked on 1 October 2026. Rules and advice can change, so check the original source before you rely on it.',
  'Grow Melbourne is a student project and is not affiliated with any council or with the organisations cited. We accept no responsibility for any loss, damage or injury that results from using these guides.',
]
