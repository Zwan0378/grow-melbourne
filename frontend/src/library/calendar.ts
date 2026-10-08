import { CARE, CARE_WARM_MONTHS } from '@/data/plantGuide'
import { daysSince, timeOfDay } from '@/library/planted'
import type { Planted } from '@/library/planted'

// the watering rhythm of the plant's current stage as one repeating calendar event, the form a phone camera reads from a QR code
const DAY = 864e5
const HOUR = 19

interface WateringEvent {
  text: string
  every: number
  until: Date | null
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
export const lastWatered = (record: Planted) => (record.watered.length ? timeOfDay(record.watered[record.watered.length - 1]) : Date.parse(record.planted))

const at7pm = (time: number) => {
  const date = new Date(time)
  date.setHours(HOUR, 0, 0, 0)
  return date
}

// local time with no zone, so the event lands at 7 pm wherever the phone is
const stamp = (date: Date) =>
  `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}T${String(date.getHours()).padStart(2, '0')}0000`

const escape = (text: string) => text.replace(/\\/g, '\\\\').replace(/[,;]/g, (c) => `\\${c}`)

export function wateringEvent(record: Planted, now: number, amount: string): WateringEvent {
  const age = daysSince(record.planted, now)
  const phase = CARE.find((p) => age < p.until)!
  const every = wateringEvery(record, now)
  // the first event is the next watering due, or this evening if it is already overdue
  const start = at7pm(Math.max(lastWatered(record) + every * DAY, now))
  const until = Number.isFinite(phase.until) ? at7pm(Date.parse(record.planted) + phase.until * DAY) : null
  const lines = [
    'BEGIN:VEVENT',
    `SUMMARY:${escape(`Water the ${record.name}`)}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(new Date(start.getTime() + 15 * 6e4))}`,
    `RRULE:FREQ=DAILY;INTERVAL=${every}${until ? `;UNTIL=${stamp(until)}` : ''}`,
    `DESCRIPTION:${escape(`${amount}.`)}`,
    'END:VEVENT',
  ]
  return { text: lines.join('\r\n'), every, until }
}
