import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, Copy, Sprout, Trash2 } from 'lucide-react'

import { NavBar } from '@/components/layout/NavBar'
import { CARE, CARE_EXTRAS, CARE_SOURCE, CARE_WARM_MONTHS, HOT_DAY_C, RAIN_ENOUGH_MM, stageOf } from '@/data/plantGuide'
import { hashSeed } from '@/library/garden/plantModel'
import { createPlantView } from '@/library/garden/plantView'
import type { PlantView } from '@/library/garden/plantView'
import { daysSince, keyOf, linkOf, parseLinks, upsert } from '@/library/planted'
import type { Planted } from '@/library/planted'
import { WEATHER_SOURCE, fetchWateringWeather } from '@/library/weather'
import type { WateringWeather } from '@/library/weather'
import { usePlanted } from '@/pages/plant/usePlanted'

const DAY = 864e5
const FORM_LABEL = { tree: 'Tree', shrub: 'Shrub', ground: 'Groundcover', pot: 'In a pot' } as const

const dateOf = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })

// when the plant next needs water: its phase sets the gap, the ground waits twice as long outside the warm months,
// enough rain counts as a watering, and a hot day brings the next one forward to this evening
function nextWater(record: Planted, now: number, weather: WateringWeather | null) {
  const age = daysSince(record.planted, now)
  const phase = CARE.find((p) => age < p.until)!
  const pot = record.form === 'pot'
  let every = pot ? phase.every.pot : phase.every.ground
  const month = new Date(now).getMonth() + 1
  if (!pot && age >= 90 && !(CARE_WARM_MONTHS as readonly number[]).includes(month)) every *= 2
  let last = Date.parse(record.watered ?? record.planted)
  let reason: string | null = null
  if (weather && weather.rain48 >= RAIN_ENOUGH_MM && last < now - DAY) {
    last = now - DAY
    reason = `${Math.round(weather.rain48)} mm of rain in the last two days counts as a watering.`
  }
  let due = last + every * DAY
  if (weather && weather.hottest >= HOT_DAY_C && due <= now + 2 * DAY) {
    due = Math.min(due, now)
    reason = `${Math.round(weather.hottest)} °C ${weather.hotDay}: water this evening, deeply.`
  }
  return { phase, due, reason, amount: pot ? phase.amount.pot : phase.amount.ground, late: Math.floor((now - due) / DAY) }
}

// the plants the reader has put in: the list on the left, the plant itself in the middle, what it needs on the right
export function MyPlantsPage() {
  const { records, current, keep } = usePlanted()
  const [weather, setWeather] = useState<WateringWeather | null>(null)
  const [failed, setFailed] = useState(false)
  const stageRef = useRef<HTMLElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const viewRef = useRef<PlantView | null>(null)
  const now = Date.now()

  useEffect(() => {
    const view = createPlantView(stageRef.current!, canvasRef.current!, () => setFailed(true))
    viewRef.current = view
    return () => {
      view.dispose()
      viewRef.current = null
    }
  }, [])

  // the plant stands at the size its age has reached, in the ground or in the pot, as it was planted
  useEffect(() => {
    if (current) viewRef.current?.show(current.form, stageOf(daysSince(current.planted)), hashSeed(keyOf(current)))
  }, [current])

  useEffect(() => {
    let live = true
    fetchWateringWeather()
      .then((next) => live && setWeather(next))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  return (
    <div className="relative h-[100dvh] overflow-clip bg-[var(--paper)] text-[var(--ink)]">
      <NavBar active="Plant At Home" />
      <h1 className="sr-only">My plants</h1>

      <section ref={stageRef} aria-label="Your plant" className="absolute inset-0 overflow-clip" style={{ background: 'radial-gradient(120% 90% at 55% 45%, #f5f2ea, #e9e5da)' }}>
        <canvas ref={canvasRef} aria-hidden="true" className={`absolute inset-0 block h-full w-full ${current && !failed ? '' : 'hidden'}`} />
        {failed && current && (
          <p className="absolute inset-0 grid place-content-center px-6 text-center text-[15px] text-[var(--ink-2)]">The 3D view can't load on this device.</p>
        )}
      </section>

      <nav aria-label="My plants" className="plant-steps">
        <div className="flex items-center gap-2.5 py-2 pl-3 pr-2">
          <Sprout size={17} strokeWidth={2} className="text-[var(--leaf)]" />
          <h2 className="flex-1 text-[16px] font-semibold tracking-[-0.02em]">I planted</h2>
        </div>
        <ul className="space-y-1.5 px-1">
          {records.map((record) => (
            <li key={keyOf(record)}>
              <button type="button" onClick={() => keep(records, record)} aria-current={current === record ? 'true' : undefined} className="plant-step">
                <span className="flex min-w-0 flex-1 flex-col leading-[1.25]">
                  <span className="truncate text-[14px] font-semibold">{record.name}</span>
                  <span className="text-[12px] text-[var(--ink-3)]">
                    {FORM_LABEL[record.form]} · day {daysSince(record.planted, now) + 1}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {records.length === 0 && <li className="px-2 py-1 text-[13px] text-[var(--ink-3)]">Nothing here yet.</li>}
        </ul>
        <Import records={records} keep={keep} />
        <a href="#/plant" className="mx-1 mb-1 flex min-h-[40px] items-center gap-2 rounded-[14px] px-3 text-[13.5px] font-semibold text-[var(--leaf)] transition-colors hover:bg-[var(--leaf-soft)]">
          <ArrowLeft size={16} strokeWidth={2} />
          Back to the garden
        </a>
      </nav>

      <aside aria-labelledby="my-plant-title" className="plant-panel is-open">
        {current ? <PlantPanel key={keyOf(current)} record={current} now={now} weather={weather} records={records} keep={keep} /> : <EmptyPanel />}
      </aside>
    </div>
  )
}

interface PanelProps {
  records: Planted[]
  keep: (next: Planted[], select: Planted | null) => void
}

function PlantPanel({ record, now, weather, records, keep }: PanelProps & { record: Planted; now: number; weather: WateringWeather | null }) {
  const [copied, setCopied] = useState(false)
  const [removing, setRemoving] = useState(false)
  const next = nextWater(record, now, weather)
  const age = daysSince(record.planted, now)
  const month = new Date(now).getMonth() + 1
  const extras = record.form === 'pot' ? [] : CARE_EXTRAS.filter((e) => (e.afterDays ? age >= e.afterDays && age < e.afterDays + 30 : e.month === month))

  const copy = async () => {
    await navigator.clipboard.writeText(linkOf(record))
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <>
      <div className="border-b border-[var(--line)] px-4 py-3">
        <h2 id="my-plant-title" className="text-[20px] font-semibold leading-tight tracking-[-0.02em]">
          {record.name}
        </h2>
        <p className="text-[13px] italic text-[var(--ink-3)]">{record.scientificName}</p>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4">
        <p className="text-[13.5px] text-[var(--ink-2)]">
          {FORM_LABEL[record.form]} · planted {dateOf(record.planted)} · day {age + 1} · {next.phase.title.toLowerCase()}
        </p>

        <div className="rounded-[18px] border border-[var(--leaf-line)] bg-[var(--leaf-soft)] px-4 py-4">
          <p className={`text-[22px] font-semibold leading-tight tracking-[-0.02em] ${next.late > 0 ? 'text-[var(--heat)]' : ''}`}>
            {next.late > 0 ? `Water it now, ${next.late} day${next.late > 1 ? 's' : ''} late` : next.late === 0 ? 'Water it today' : next.late === -1 ? 'Water it tomorrow' : `Water it ${dateOf(new Date(next.due).toISOString())}`}
          </p>
          <p className="mt-1 text-[14.5px] text-[var(--ink-2)]">{next.amount}.</p>
          {next.reason && (
            <p className="mt-2 text-[13.5px] leading-snug">
              {next.reason}{' '}
              <a href={WEATHER_SOURCE.href} target="_blank" rel="noreferrer" className="text-[var(--ink-3)] underline underline-offset-2">
                {WEATHER_SOURCE.title}
              </a>
            </p>
          )}
          <button
            type="button"
            onClick={() => keep(upsert(records, { ...record, watered: new Date(now).toISOString() }), record)}
            className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[var(--leaf)] text-[15px] font-semibold text-[var(--on-leaf)] transition-colors hover:bg-[var(--leaf-bright)]"
          >
            <Check size={16} strokeWidth={2.2} />
            Watered today
          </button>
          <p className="mt-2.5 text-[12px] leading-snug text-[var(--ink-3)]">
            {record.watered ? `Last watered ${dateOf(record.watered)} · ` : ''}Source: {CARE_SOURCE}
          </p>
        </div>

        {extras.map((extra) => (
          <div key={extra.text} className="rounded-[18px] border border-[var(--line)] bg-[var(--card)] px-4 py-3.5">
            <p className="font-tech text-[12px] uppercase tracking-[0.08em] text-[var(--ink-3)]">Also this month</p>
            <p className="mt-1 text-[14px] leading-snug">{extra.text}</p>
            <p className="mt-1.5 text-[12px] leading-snug text-[var(--ink-3)]">Source: {CARE_SOURCE}.</p>
          </div>
        ))}

        <div>
          <p className="mb-1.5 text-[14px] font-semibold">Link to this plant</p>
          <div className="flex gap-2">
            <input readOnly value={linkOf(record)} onFocus={(event) => event.target.select()} aria-label="Link to this plant" className="planted-field min-w-0 flex-1 font-tech text-[12px]" />
            <button type="button" onClick={copy} aria-label="Copy the link" className={`plant-arrow ${copied ? 'is-next' : ''}`}>
              {copied ? <Check size={17} strokeWidth={2.2} /> : <Copy size={17} strokeWidth={2} />}
            </button>
          </div>
          <p className="mt-1.5 text-[12.5px] leading-snug text-[var(--ink-3)]">
            The link holds the whole record and opens this plant on any device. Nothing is stored on our side.
          </p>
        </div>

        {removing ? (
          <div className="flex items-center gap-2 rounded-[14px] border border-[rgb(217_45_32/30%)] bg-[rgb(217_45_32/5%)] py-2 pl-3.5 pr-2">
            <p className="flex-1 text-[13.5px] text-[var(--heat)]">Remove {record.name}? This cannot be undone.</p>
            <button type="button" onClick={() => keep(records.filter((r) => keyOf(r) !== keyOf(record)), null)} className="min-h-[36px] rounded-full bg-[var(--heat)] px-4 text-[13.5px] font-semibold text-white">
              Remove
            </button>
            <button type="button" onClick={() => setRemoving(false)} className="min-h-[36px] rounded-full px-3 text-[13.5px] font-semibold text-[var(--ink-2)]">
              Keep
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setRemoving(true)}
            className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-full border border-[var(--line)] bg-[var(--card)] text-[14px] font-semibold text-[var(--ink-2)] transition-colors hover:border-[rgb(217_45_32/40%)] hover:text-[var(--heat)]"
          >
            <Trash2 size={15} strokeWidth={2} />
            Remove from the list
          </button>
        )}
      </div>
    </>
  )
}

function EmptyPanel() {
  return (
    <>
      <div className="border-b border-[var(--line)] px-4 py-3">
        <h2 id="my-plant-title" className="text-[20px] font-semibold leading-tight tracking-[-0.02em]">
          Nothing planted yet
        </h2>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4">
        <p className="text-[14.5px] leading-relaxed text-[var(--ink-2)]">
          Pick a plant in the garden and press <b>I planted this</b>, and it is kept here with when to water it next. Plants from
          another device go in on the left, by their links.
        </p>
        <a
          href="#/plant"
          className="flex min-h-[48px] items-center justify-center rounded-full bg-[var(--leaf)] px-6 text-[15px] font-semibold text-[var(--on-leaf)] transition-colors hover:bg-[var(--leaf-bright)]"
        >
          Choose a plant in the garden
        </a>
      </div>
    </>
  )
}

// links from another device, one or many, pasted in and added together
function Import({ records, keep }: PanelProps) {
  const [pasted, setPasted] = useState('')
  const [added, setAdded] = useState<number | null>(null)

  const add = () => {
    const found = parseLinks(pasted)
    if (found.length) keep(found.reduce(upsert, records), found[found.length - 1])
    setAdded(found.length)
    if (found.length) setPasted('')
  }

  return (
    <div className="mx-1 my-2 border-t border-[var(--line)] px-2 pt-3">
      <label htmlFor="planted-paste" className="mb-1.5 block text-[13px] font-semibold">
        Add plants from their links
      </label>
      <textarea
        id="planted-paste"
        rows={2}
        value={pasted}
        onChange={(event) => {
          setPasted(event.target.value)
          setAdded(null)
        }}
        placeholder="Paste one or more links"
        className="planted-field w-full resize-none text-[12.5px]"
      />
      <div className="mt-1.5 flex items-center gap-2">
        <button
          type="button"
          onClick={add}
          disabled={!pasted.trim()}
          className="min-h-[36px] rounded-full border border-[var(--leaf-line)] bg-[var(--card)] px-4 text-[13px] font-semibold text-[var(--leaf)] transition-colors hover:border-[var(--leaf)] disabled:opacity-50"
        >
          Add
        </button>
        {added !== null && (
          <p className={`text-[12px] leading-snug ${added ? 'text-[var(--ink-2)]' : 'text-[var(--heat)]'}`}>
            {added ? `${added} added.` : 'No plant links found.'}
          </p>
        )}
      </div>
    </div>
  )
}
