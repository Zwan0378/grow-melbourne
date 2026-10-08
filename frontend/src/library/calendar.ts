import { CARE, CARE_WARM_MONTHS, HOT_DAY_C, RAIN_ENOUGH_MM } from '@/data/plantGuide'
import { daysSince, isWateringDay, timeOfDay } from '@/library/planted'
import type { Planted } from '@/library/planted'
import type { WateringWeather } from '@/library/weather'

// the watering rhythm of the plant's current stage as one repeating calendar event, the form a phone camera reads from a QR code
const DAY = 864e5
const HOUR = 19

interface WateringEvent {
  text: string
  every: number
  until: Date | null
  start: Date
}

// how the soil a species likes stretches or shortens the gap between waterings
const SOIL_FACTOR = { dry: 1.5, moist: 1, wet: 0.6 } as const
export const SOIL_NOTE = {
  dry: 'Likes dry, draining soil, so it waits longer between waterings.',
  moist: null,
  wet: 'Likes wet ground, so it is watered more often.',
} as const

// days between waterings in the current stage: the ground waits twice as long outside the warm months, and the species' soil tells the rest
export function wateringEvery(record: Planted, now: number): number {
  const age = daysSince(record.planted, now)
  const phase = CARE.find((p) => age < p.until)!
  const pot = record.form === 'pot'
  let every = pot ? phase.every.pot : phase.every.ground
  const month = new Date(now).getMonth() + 1
  if (!pot && age >= 90 && !(CARE_WARM_MONTHS as readonly number[]).includes(month)) every *= 2
  return Math.max(1, Math.round(every * SOIL_FACTOR[record.soil]))
}

// when the plant was last watered, or put in
export const lastWatered = (record: Planted) => {
  const day = record.watered[record.watered.length - 1]
  return isWateringDay(day) ? timeOfDay(day) : Date.parse(record.planted)
}

export function calendarDaysBetween(later: number, earlier: number): number {
  const ordinal = (time: number) => {
    const local = new Date(time)
    const date = new Date(0)
    date.setUTCFullYear(local.getFullYear(), local.getMonth(), local.getDate())
    return date.getTime() / DAY
  }
  return ordinal(later) - ordinal(earlier)
}

const at7pm = (time: number) => {
  const date = new Date(time)
  date.setHours(HOUR, 0, 0, 0)
  return date
}

const addDays = (time: number, days: number) => {
  const date = new Date(time)
  date.setDate(date.getDate() + days)
  return date.getTime()
}

// Both the page and calendar use this date, including a phase/season change
// before the next watering. Calendar-day arithmetic keeps the time across DST.
export function nextWater(record: Planted, now: number, weather: WateringWeather | null) {
  const phase = CARE.find((p) => daysSince(record.planted, now) < p.until)!
  let last = lastWatered(record)
  let reason: string | null = null
  if (weather && weather.rain48 >= RAIN_ENOUGH_MM && last < addDays(now, -1)) {
    last = addDays(now, -1)
    reason = `${Math.round(weather.rain48)} mm of rain in the last two days counts as a watering.`
  }
  let due = addDays(last, wateringEvery(record, now))
  if (calendarDaysBetween(due, now) > 0) {
    // The largest interval is 90 days (an established dry-soil plant in winter).
    for (let day = 0; day <= 90; day++) {
      const evening = at7pm(addDays(now, day)).getTime()
      const candidate = addDays(last, wateringEvery(record, evening))
      if (calendarDaysBetween(candidate, evening) <= 0) {
        due = Math.max(candidate, addDays(now, day))
        break
      }
    }
  }
  if (weather && weather.hottest >= HOT_DAY_C && due <= addDays(now, 2) && calendarDaysBetween(now, last) > 0) {
    due = Math.min(due, now)
    reason = `${Math.round(weather.hottest)} °C ${weather.hotDay}: water this evening, deeply.`
  }
  return { phase, due, reason, amount: record.form === 'pot' ? phase.amount.pot : phase.amount.ground, late: calendarDaysBetween(now, due) }
}

function cadenceBoundary(record: Planted, start: number): number {
  const age = daysSince(record.planted, start)
  const phase = CARE.find((p) => age < p.until)!
  let boundary = Date.parse(record.planted) + phase.until * DAY
  if (record.form !== 'pot' && age >= 90) {
    const date = new Date(start)
    const year = date.getFullYear()
    const season = date.getMonth() < 3 ? new Date(year, 3, 1) : date.getMonth() < 9 ? new Date(year, 9, 1) : new Date(year + 1, 3, 1)
    boundary = Math.min(boundary, season.getTime())
  }
  return boundary
}

// local time with no zone, so the event lands at 7 pm wherever the phone is
const stamp = (date: Date) =>
  `${String(date.getFullYear()).padStart(4, '0')}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}T${String(date.getHours()).padStart(2, '0')}${String(date.getMinutes()).padStart(2, '0')}${String(date.getSeconds()).padStart(2, '0')}`

const escape = (text: string) => text.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/[,;]/g, (c) => `\\${c}`)

export function wateringEvent(record: Planted, now: number, weather: WateringWeather | null): WateringEvent {
  const next = nextWater(record, now, weather)
  const start = at7pm(Math.max(next.due, now))
  const phase = CARE.find((p) => daysSince(record.planted, start.getTime()) < p.until)!
  const every = wateringEvery(record, start.getTime())
  const amount = record.form === 'pot' ? phase.amount.pot : phase.amount.ground
  const boundary = cadenceBoundary(record, start.getTime())
  const until = Number.isFinite(boundary) ? at7pm(boundary) : null
  if (until && until.getTime() >= boundary) until.setDate(until.getDate() - 1)
  const lines = [
    'BEGIN:VEVENT',
    `SUMMARY:${escape(`Water the ${record.name}`)}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(new Date(start.getTime() + 15 * 6e4))}`,
    `RRULE:FREQ=DAILY;INTERVAL=${every}${until ? `;UNTIL=${stamp(until)}` : ''}`,
    `DESCRIPTION:${escape(`${amount}. Check My plants for weather changes and renew reminders when this schedule ends.`)}`,
    'END:VEVENT',
  ]
  return { text: lines.join('\r\n'), every, until, start }
}
