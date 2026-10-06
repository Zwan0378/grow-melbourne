import type { PlantSuggestion } from '@/types'

// a plant the reader has put in: the record lives in its link and in this browser, nothing is sent anywhere
export type PlantForm = 'tree' | 'shrub' | 'ground' | 'pot'

export interface Planted {
  id: string
  name: string
  scientificName: string
  form: PlantForm
  // ISO times: when "I planted this" was pressed, and the last watering logged
  planted: string
  watered: string | null
}

const KEY = 'gm-planted'
const DAY = 864e5
const CURRENT_KEY = 'gm-planted-current'

export const daysSince = (iso: string, now = Date.now()) => Math.max(0, Math.floor((now - Date.parse(iso)) / DAY))

// the mature height tells the form apart; pots are their own form whatever grows in them
export function formOf(plant: PlantSuggestion, inPot: boolean): PlantForm {
  if (inPot) return 'pot'
  const size = plant.matureSize
  const height = /(\d+(?:\.\d+)?)\s*(?:–|-|to)?\s*(\d+(?:\.\d+)?)?\s*m\b\s*(?:high|tall)/i.exec(size)
  if (!height) return /prostrate|trailing|twining|climber|foliage|spreading/i.test(size) ? 'ground' : 'shrub'
  const tallest = parseFloat(height[2] ?? height[1])
  return tallest >= 4 ? 'tree' : tallest >= 1 ? 'shrub' : 'ground'
}

export function load(): Planted[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list.filter(valid) : []
  } catch {
    return []
  }
}

export function save(list: Planted[]) {
  localStorage.setItem(KEY, JSON.stringify(list))
}

export function loadCurrent(): string | null {
  return localStorage.getItem(CURRENT_KEY)
}

export function saveCurrent(id: string | null) {
  if (id) localStorage.setItem(CURRENT_KEY, id)
  else localStorage.removeItem(CURRENT_KEY)
}

// the link carries the whole record, so it restores on another device without an account
export function linkOf(record: Planted): string {
  const query = new URLSearchParams({ tree: record.id, planted: record.planted, name: record.name, sci: record.scientificName, form: record.form })
  if (record.watered) query.set('watered', record.watered)
  return `${location.origin}${location.pathname}#/plant?${query}`
}

const FORMS: readonly PlantForm[] = ['tree', 'shrub', 'ground', 'pot']

function valid(record: unknown): record is Planted {
  if (!record || typeof record !== 'object') return false
  const r = record as Record<string, unknown>
  return (
    typeof r.id === 'string' && /^[a-z0-9-]{1,80}$/.test(r.id) &&
    typeof r.name === 'string' && r.name.length > 0 && r.name.length <= 80 &&
    typeof r.scientificName === 'string' && r.scientificName.length <= 80 &&
    FORMS.includes(r.form as PlantForm) &&
    typeof r.planted === 'string' && Number.isFinite(Date.parse(r.planted)) &&
    (r.watered === null || (typeof r.watered === 'string' && Number.isFinite(Date.parse(r.watered))))
  )
}

// reads every plant link out of pasted text; anything that is not a complete record is left out
export function parseLinks(text: string): Planted[] {
  const out: Planted[] = []
  for (const match of text.matchAll(/#\/plant\?([^\s#]+)/g)) {
    const q = new URLSearchParams(match[1])
    const record = {
      id: q.get('tree') ?? '',
      name: q.get('name') ?? '',
      scientificName: q.get('sci') ?? '',
      form: q.get('form') ?? '',
      planted: q.get('planted') ?? '',
      watered: q.get('watered'),
    }
    if (valid(record) && !out.some((r) => keyOf(r) === keyOf(record))) out.push(record)
  }
  return out
}

// a link opened in the address bar imports its record once, then the address goes back to the plain page
export function takeFromAddress(): Planted | null {
  const found = parseLinks(location.hash)[0] ?? null
  if (found) history.replaceState(null, '', `${location.pathname}#/plant`)
  return found
}

export const keyOf = (record: Planted) => `${record.id}@${record.planted}`

export function upsert(list: Planted[], record: Planted): Planted[] {
  return [...list.filter((r) => keyOf(r) !== keyOf(record)), record]
}

