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

// the soil a species likes, read from its catalogue line; a plant that takes both is treated as moist
export function soilOf(plant: PlantSuggestion): Soil {
  const text = plant.lightAndSoil.toLowerCase()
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

// a watering logged today; a second press on the same day changes nothing
export function waterToday(record: Planted, now: number): Planted {
  const day = dayOf(now)
  return record.watered.includes(day) ? record : { ...record, watered: [...record.watered, day] }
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

function valid(record: unknown): record is Planted {
  if (!record || typeof record !== 'object') return false
  const r = record as Record<string, unknown>
  return (
    typeof r.id === 'string' && /^[a-z0-9-]{1,80}$/.test(r.id) &&
    typeof r.name === 'string' && r.name.length > 0 && r.name.length <= 80 &&
    typeof r.scientificName === 'string' && r.scientificName.length <= 80 &&
    FORMS.includes(r.form as PlantForm) &&
    SOILS.includes(r.soil as Soil) &&
    typeof r.planted === 'string' && Number.isFinite(Date.parse(r.planted)) &&
    Array.isArray(r.watered) && r.watered.length <= 20000 && r.watered.every((w) => typeof w === 'string' && DAY_FORM.test(w))
  )
}

// reads every plant link out of pasted text, even links run together; anything that is not a complete record is left out
export function parseLinks(text: string): Planted[] {
  const out: Planted[] = []
  for (const match of text.matchAll(/#\/plant\?((?:(?!https?:\/\/)[^\s#])+)/g)) {
    const q = new URLSearchParams(match[1])
    const record = {
      id: q.get('tree') ?? '',
      name: q.get('name') ?? '',
      scientificName: q.get('sci') ?? '',
      form: q.get('form') ?? '',
      soil: q.get('soil') ?? '',
      planted: q.get('planted') ?? '',
      watered: q.get('watered')?.split(',') ?? [],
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

