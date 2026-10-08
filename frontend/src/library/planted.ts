import type { PlantSuggestion } from '@/types'

// a plant the reader has put in: the record lives in its link and in this browser, nothing is sent anywhere
export type PlantForm = 'tree' | 'shrub' | 'ground' | 'pot'
// the soil the species likes, from the catalogue: a dry-soil plant waits longer between waterings, a wet-soil one less
type Soil = 'dry' | 'moist' | 'wet'

export interface Planted {
  id: string
  name: string
  scientificName: string
  form: PlantForm
  soil: Soil
  // the ISO time "I planted this" was pressed, and the days watered, as local dates, oldest first, one entry per day
  planted: string
  watered: string[]
}

export const PLANTED_KEY = 'gm-planted'
const DAY = 864e5
export const CURRENT_KEY = 'gm-planted-current'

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

// the soil a species likes, read from its catalogue line; a plant that takes both is treated as moist
export function soilOf(plant: PlantSuggestion): Soil {
  const text = plant.lightAndSoil.toLowerCase().replace(/\b(?:avoid(?:ing)?|without|not|no)\b[^.;]*/g, '')
  if (/wet|bogg|waterlogg|flood|swamp|inundat/.test(text)) return 'wet'
  if (/\bdry\b|drier|drought|dryness/.test(text) && !/moist|damp/.test(text)) return 'dry'
  return 'moist'
}

// a calendar day in this browser's time zone, the form the watering days are kept in
export const dayOf = (time: number) => {
  const date = new Date(time)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

// a watering day as a time of that day, for working out when the next one is due
export const timeOfDay = (day: string) => Date.parse(`${day}T12:00`)

export function isWateringDay(value: unknown): value is string {
  if (typeof value !== 'string' || !DAY_FORM.test(value)) return false
  const time = timeOfDay(value)
  return Number.isFinite(time) && dayOf(time) === value
}

const wateringDays = (days: string[]) => [...new Set(days)].sort()

// a watering logged today; a second press on the same day changes nothing
export function waterToday(record: Planted, now: number): Planted {
  const day = dayOf(now)
  return record.watered.includes(day) ? record : { ...record, watered: wateringDays([...record.watered, day]) }
}

export function load(): Planted[] {
  const list: unknown = JSON.parse(localStorage.getItem(PLANTED_KEY) ?? '[]')
  if (!Array.isArray(list)) throw new Error('Invalid saved plant list')
  const records = list.map((record) => readRecord(record, true))
  if (records.some((record) => record === null)) throw new Error('Invalid saved plant record')
  return records as Planted[]
}

export function save(list: Planted[]) {
  localStorage.setItem(PLANTED_KEY, JSON.stringify(list))
}

export type PlantChange =
  | { kind: 'add'; records: Planted[] }
  | { kind: 'water'; key: string; at: number }
  | { kind: 'remove'; key: string }

// Read and write under the same origin-wide lock; never use a page's old snapshot.
export async function changePlants(change: PlantChange): Promise<Planted[]> {
  if (!navigator.locks) throw new Error('Open this site over HTTPS in an updated browser to save plants safely.')
  return navigator.locks.request(PLANTED_KEY, () => {
    const records = load()
    let next: Planted[]
    if (change.kind === 'add') next = change.records.reduce(upsert, records)
    else if (change.kind === 'remove') next = records.filter((r) => keyOf(r) !== change.key)
    else {
      if (!records.some((r) => keyOf(r) === change.key)) throw new Error('This plant was removed in another tab. Refresh the list before watering.')
      next = records.map((r) => keyOf(r) === change.key ? waterToday(r, change.at) : r)
    }
    save(next)
    return next
  })
}

export function loadCurrent(): string | null {
  return localStorage.getItem(CURRENT_KEY)
}

export function saveCurrent(id: string | null) {
  if (id) localStorage.setItem(CURRENT_KEY, id)
  else localStorage.removeItem(CURRENT_KEY)
}

// the link carries the record, so it restores on another device without an account; of the watering days it carries the latest, so it stays a link and not a page
const LINK_DAYS = 30

export function linkOf(record: Planted): string {
  const query = new URLSearchParams({ tree: record.id, planted: record.planted, name: record.name, sci: record.scientificName, form: record.form, soil: record.soil })
  if (record.watered.length) query.set('watered', record.watered.slice(-LINK_DAYS).join(','))
  return `${location.origin}${location.pathname}#/plant?${query}`
}

const FORMS: readonly PlantForm[] = ['tree', 'shrub', 'ground', 'pot']
const SOILS: readonly Soil[] = ['dry', 'moist', 'wet']
const DAY_FORM = /^\d{4}-\d{2}-\d{2}$/
// These catalogue entries were previously classified as wet because their warnings were read as preferences.
const CORRECTED_WET_SOILS = new Set(['geranium-retrorsum', 'themeda-triandra'])

function readRecord(record: unknown, recoverWatering = false): Planted | null {
  if (!record || typeof record !== 'object') return null
  const r = record as Record<string, unknown>
  // The first version stored one ISO watering time and had no soil field.
  const legacy = r.soil === undefined && (r.watered === null || typeof r.watered === 'string')
  const soil = legacy ? 'moist' : r.soil
  let watered = r.watered
  if (legacy) {
    if (r.watered === null) watered = []
    else if (typeof r.watered === 'string' && Number.isFinite(Date.parse(r.watered))) watered = [dayOf(Date.parse(r.watered))]
    else return null
  }
  if (!(
    typeof r.id === 'string' && /^[a-z0-9-]{1,80}$/.test(r.id) &&
    typeof r.name === 'string' && r.name.length > 0 && r.name.length <= 80 &&
    typeof r.scientificName === 'string' && r.scientificName.length <= 80 &&
    FORMS.includes(r.form as PlantForm) &&
    SOILS.includes(soil as Soil) &&
    typeof r.planted === 'string' && Number.isFinite(Date.parse(r.planted)) &&
    Array.isArray(watered) && (recoverWatering || watered.length <= 20000)
  )) return null
  const days = watered.filter(isWateringDay)
  // Recover already-saved records without letting a malformed imported link replace them.
  if (!recoverWatering && days.length !== watered.length) return null
  return {
    id: r.id, name: r.name, scientificName: r.scientificName, form: r.form as PlantForm,
    soil: soil === 'wet' && CORRECTED_WET_SOILS.has(r.id) ? 'moist' : soil as Soil,
    planted: r.planted, watered: wateringDays(days),
  }
}

// reads every plant link out of pasted text, even links run together; anything that is not a complete record is left out
export function parseLinks(text: string): Planted[] {
  let out: Planted[] = []
  for (const match of text.matchAll(/#\/plant\?((?:(?!https?:\/\/)[^\s#])+)/g)) {
    const q = new URLSearchParams(match[1])
    const record = readRecord({
      id: q.get('tree') ?? '',
      name: q.get('name') ?? '',
      scientificName: q.get('sci') ?? '',
      form: q.get('form') ?? '',
      soil: q.get('soil') ?? undefined,
      planted: q.get('planted') ?? '',
      watered: q.has('soil') ? q.get('watered')?.split(',') ?? [] : q.get('watered'),
    })
    if (record) out = upsert(out, record)
  }
  return out
}

export const keyOf = (record: Planted) => `${record.id}@${record.planted}`

export function upsert(list: Planted[], record: Planted): Planted[] {
  const existing = list.find((r) => keyOf(r) === keyOf(record))
  const merged = existing ? { ...record, ...existing, watered: wateringDays([...existing.watered, ...record.watered]) } : record
  return [...list.filter((r) => keyOf(r) !== keyOf(record)), merged]
}

