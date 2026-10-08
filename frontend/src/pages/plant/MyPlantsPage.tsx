import { useEffect, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import { ArrowLeft, CalendarPlus, Check, ChevronRight, Copy, Droplets, History, Link2, Sprout, Trash2, X } from 'lucide-react'
import QRCode from 'qrcode'

import { NavBar } from '@/components/layout/NavBar'
import { CARE, CARE_EXTRAS, CARE_SOURCE, HOT_DAY_C, RAIN_ENOUGH_MM, stageOf } from '@/data/plantGuide'
import { SOIL_NOTE, lastWatered, wateringEvent, wateringEvery } from '@/library/calendar'
import { hashSeed } from '@/library/garden/plantModel'
import { createPlantView } from '@/library/garden/plantView'
import type { PlantView } from '@/library/garden/plantView'
import { dayOf, daysSince, keyOf, linkOf, parseLinks, upsert, waterToday } from '@/library/planted'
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
  const every = wateringEvery(record, now)
  let last = lastWatered(record)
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

  // the plant stands at the size its age has reached, in the ground or in the pot, as it was planted; with none, the spot waits empty
  useEffect(() => {
    if (current) viewRef.current?.show({ id: current.id, form: current.form }, stageOf(daysSince(current.planted)), hashSeed(keyOf(current)))
    else viewRef.current?.show(null, 0, 0)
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
        <canvas ref={canvasRef} aria-hidden="true" className={`absolute inset-0 block h-full w-full ${failed ? 'hidden' : ''}`} />
        {failed && (
          <p className="absolute inset-0 grid place-content-center px-6 text-center text-[15px] text-[var(--ink-2)]">The 3D view can't load on this device.</p>
        )}
      </section>

      <div className="my-plants-side">
        <a href="#/plant" className="plant-back">
          <ArrowLeft size={18} strokeWidth={2.2} />
          Back to the garden
        </a>

        <nav aria-label="My plants" className="plant-steps">
        <div className="flex items-center gap-2.5 py-2 pl-3 pr-2">
          <Sprout size={17} strokeWidth={2} className="text-[var(--leaf)]" />
          <h2 className="flex-1 text-[16px] font-semibold tracking-[-0.02em]">I planted</h2>
          {records.length > 0 && <AllLinks records={records} now={now} />}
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
        </nav>

        <Import records={records} keep={keep} />
      </div>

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
  const calendarRef = useRef<HTMLDialogElement>(null)
  const historyRef = useRef<HTMLDialogElement>(null)
  const next = nextWater(record, now, weather)
  const wateredToday = record.watered.includes(dayOf(now))
  const age = daysSince(record.planted, now)
  const month = new Date(now).getMonth() + 1
  const extras = record.form === 'pot' ? [] : CARE_EXTRAS.filter((e) => (e.afterDays ? age >= e.afterDays && age < e.afterDays + 30 : e.month === month))
  const headline =
    next.late > 0 ? `Water it now, ${next.late} day${next.late > 1 ? 's' : ''} late` : next.late === 0 ? 'Water it today' : next.late === -1 ? 'Water it tomorrow' : `Water it ${dateOf(new Date(next.due).toISOString())}`

  const copy = async () => {
    await navigator.clipboard.writeText(linkOf(record))
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <>
      <div className="flex items-start gap-3 border-b border-[var(--line)] px-5 py-4">
        <div className="min-w-0 flex-1">
          <h2 id="my-plant-title" className="text-[24px] font-semibold leading-tight tracking-[-0.02em]">
            {record.name}
          </h2>
          <p className="mt-0.5 text-[14px] italic text-[var(--ink-3)]">{record.scientificName}</p>
        </div>
        <button
          type="button"
          onClick={copy}
          aria-label={copied ? 'Link copied' : 'Copy the link to this plant'}
          className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[14px] font-semibold transition-colors ${copied ? 'border-[var(--leaf)] bg-[var(--leaf-soft)] text-[var(--leaf)]' : 'border-[var(--leaf-line)] bg-[var(--card)] text-[var(--leaf)] hover:bg-[var(--leaf-soft)]'}`}
        >
          {copied ? <Check size={15} strokeWidth={2.2} /> : <Copy size={15} strokeWidth={2} />}
          {copied ? 'Copied' : 'Link'}
        </button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-5">
        <dl className="grid grid-cols-3 gap-2">
          <Tile label={dateOf(record.planted)}>Day {age + 1}</Tile>
          <Tile label="Where it grows">{FORM_LABEL[record.form]}</Tile>
          <Tile label="Stage">{next.phase.title}</Tile>
        </dl>

        <div className="rounded-[20px] border border-[var(--leaf-line)] bg-[var(--leaf-soft)] px-5 py-5">
          <p className="flex items-center gap-1.5 font-tech text-[12px] uppercase tracking-[0.08em] text-[var(--leaf)]">
            <Droplets size={14} strokeWidth={2} />
            Watering
          </p>
          <p className={`mt-2 text-[26px] font-semibold leading-tight tracking-[-0.02em] ${next.late > 0 ? 'text-[var(--heat)]' : ''}`}>{headline}</p>
          <p className="mt-1.5 text-[15px] text-[var(--ink-2)]">{next.amount}.</p>
          {SOIL_NOTE[record.soil] && <p className="mt-1 text-[14px] leading-snug text-[var(--ink-2)]">{SOIL_NOTE[record.soil]}</p>}
          {next.reason && (
            <p className="mt-2 text-[14px] leading-snug">
              {next.reason}{' '}
              <a href={WEATHER_SOURCE.href} target="_blank" rel="noreferrer" className="text-[var(--ink-3)] underline underline-offset-2">
                {WEATHER_SOURCE.title}
              </a>
            </p>
          )}
          <button
            type="button"
            onClick={() => keep(upsert(records, waterToday(record, now)), record)}
            disabled={wateredToday}
            className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[var(--leaf)] text-[16px] font-semibold text-[var(--on-leaf)] transition-colors hover:bg-[var(--leaf-bright)] disabled:bg-[var(--leaf-soft)] disabled:text-[var(--leaf)]"
          >
            <Check size={17} strokeWidth={2.2} />
            {wateredToday ? 'Done for today' : 'Watered today'}
          </button>
          <button
            type="button"
            onClick={() => calendarRef.current!.showModal()}
            aria-haspopup="dialog"
            className="mt-2 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[var(--leaf-line)] bg-[var(--card)] text-[15px] font-semibold text-[var(--leaf)] transition-colors hover:bg-[var(--leaf-soft)]"
          >
            <CalendarPlus size={16} strokeWidth={2} />
            Add to my calendar
          </button>
          {record.watered.length > 0 && (
            <button
              type="button"
              onClick={() => historyRef.current!.showModal()}
              aria-haspopup="dialog"
              className="mt-3 flex w-full items-center gap-3 rounded-[16px] border border-[var(--line)] bg-[var(--card)] py-2.5 pl-3 pr-3 text-left transition-colors hover:border-[var(--leaf-line)] hover:bg-[var(--leaf-soft)]"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--leaf-soft)] text-[var(--leaf)]">
                <History size={17} strokeWidth={2} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col leading-[1.25]">
                <span className="text-[14px] font-semibold">Watering history</span>
                <span className="truncate text-[12.5px] text-[var(--ink-3)]">
                  {record.watered.length} {record.watered.length === 1 ? 'time' : 'times'} · last on {dateOf(`${record.watered[record.watered.length - 1]}T12:00`)}
                </span>
              </span>
              <ChevronRight size={18} strokeWidth={2} className="shrink-0 text-[var(--ink-3)]" />
            </button>
          )}
        </div>

        {extras.map((extra) => (
          <div key={extra.text} className="rounded-[20px] border border-[var(--line)] bg-[var(--card)] px-5 py-4">
            <p className="font-tech text-[12px] uppercase tracking-[0.08em] text-[var(--ink-3)]">Also this month</p>
            <p className="mt-1.5 text-[15px] leading-snug">{extra.text}</p>
          </div>
        ))}

        <div className="mt-auto pt-2">
          <HoldToRemove name={record.name} onRemove={() => keep(records.filter((r) => keyOf(r) !== keyOf(record)), null)} />
        </div>
      </div>

      <CalendarDialog dialogRef={calendarRef} record={record} now={now} amount={next.amount} />
      <HistoryDialog dialogRef={historyRef} record={record} />

      <p className="border-t border-[var(--line)] px-5 py-3 text-[12px] leading-snug text-[var(--ink-3)]">
        Watering from {CARE_SOURCE}. The link carries the whole record; nothing is stored on our side.
      </p>
    </>
  )
}

// the stage's watering rhythm as a QR code: the phone camera reads the event and offers to add it to the calendar
function CalendarDialog({ dialogRef, record, now, amount }: { dialogRef: RefObject<HTMLDialogElement | null>; record: Planted; now: number; amount: string }) {
  const event = wateringEvent(record, now, amount)
  const [image, setImage] = useState('')
  useEffect(() => {
    let live = true
    QRCode.toDataURL(event.text, { errorCorrectionLevel: 'M', margin: 1, width: 480, color: { dark: '#1f2a22', light: '#fffdf8' } })
      .then((url) => live && setImage(url))
      .catch(() => live && setImage(''))
    return () => {
      live = false
    }
  }, [event.text])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="calendar-title"
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      className="plant-disclaimer !w-[min(400px,calc(100%-32px))]"
    >
      <div className="flex items-center gap-3 border-b border-[var(--line)] py-3 pl-5 pr-3.5">
        <h2 id="calendar-title" className="flex-1 text-[19px] font-semibold tracking-[-0.02em]">
          Watering in your calendar
        </h2>
        <button type="button" onClick={() => dialogRef.current!.close()} aria-label="Close" className="plant-close">
          <X size={18} strokeWidth={2} />
        </button>
      </div>
      <div className="flex flex-col items-center gap-4 px-6 pb-7 pt-6 text-center">
        {image ? (
          <img src={image} alt={`QR code for the event: water the ${record.name}`} width={232} height={232} className="rounded-[18px] border border-[var(--line)] bg-[var(--card)] p-3" />
        ) : (
          <div className="grid h-[232px] w-[232px] place-items-center rounded-[18px] bg-[var(--sunk)] text-[13px] text-[var(--ink-3)]">The code could not be made.</div>
        )}
        <p className="text-[16px] font-semibold leading-snug">Scan with your phone camera, then tap Add to Calendar.</p>
        <p className="text-[14px] text-[var(--ink-3)]">
          Every {event.every === 1 ? 'day' : `${event.every} days`} at 7 pm{event.until ? ` until ${new Date(event.until).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}` : ''}
        </p>
      </div>
    </dialog>
  )
}

// the plant leaves the list only after the button is held for three seconds; letting go earlier keeps it
const HOLD_MS = 3000

function HoldToRemove({ name, onRemove }: { name: string; onRemove: () => void }) {
  const [holding, setHolding] = useState(false)
  const timer = useRef(0)

  const start = () => {
    if (timer.current) return
    setHolding(true)
    timer.current = window.setTimeout(() => {
      timer.current = 0
      setHolding(false)
      onRemove()
    }, HOLD_MS)
  }
  const stop = () => {
    window.clearTimeout(timer.current)
    timer.current = 0
    setHolding(false)
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])

  return (
    <button
      type="button"
      aria-label={`Hold for three seconds to remove ${name} from the list`}
      onPointerDown={(event) => {
        if (event.button === 0) start()
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onKeyDown={(event) => {
        if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) {
          event.preventDefault()
          start()
        }
      }}
      onKeyUp={stop}
      onBlur={stop}
      onContextMenu={(event) => event.preventDefault()}
      className={`plant-hold ${holding ? 'is-holding' : ''}`}
    >
      <span className="plant-hold-fill" aria-hidden="true" />
      <span className="relative flex items-center gap-2">
        <Trash2 size={16} strokeWidth={2} />
        {holding ? 'Keep holding…' : 'Hold to remove from the list'}
      </span>
    </button>
  )
}

// every day the plant was watered, newest first, month by month
function HistoryDialog({ dialogRef, record }: { dialogRef: RefObject<HTMLDialogElement | null>; record: Planted }) {
  const months: { title: string; days: string[] }[] = []
  for (const day of [...record.watered].reverse()) {
    const title = new Date(`${day}T12:00`).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })
    const last = months[months.length - 1]
    if (last?.title === title) last.days.push(day)
    else months.push({ title, days: [day] })
  }
  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="history-title"
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      className="plant-disclaimer plant-tall !w-[min(440px,calc(100%-32px))]"
    >
      <div className="flex items-center gap-3 border-b border-[var(--line)] py-3 pl-5 pr-3.5">
        <div className="flex-1">
          <h2 id="history-title" className="text-[19px] font-semibold tracking-[-0.02em]">
            Watering history
          </h2>
          <p className="text-[13px] text-[var(--ink-3)]">
            {record.watered.length} {record.watered.length === 1 ? 'watering' : 'waterings'} since {dateOf(record.planted)}
          </p>
        </div>
        <button type="button" onClick={() => dialogRef.current!.close()} aria-label="Close" className="plant-close">
          <X size={18} strokeWidth={2} />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
        {months.map((month) => (
          <section key={month.title}>
            <h3 className="font-tech text-[12px] uppercase tracking-[0.08em] text-[var(--ink-3)]">{month.title}</h3>
            <ul className="mt-1.5 flex flex-wrap gap-1.5">
              {month.days.map((day) => (
                <li key={day} className="rounded-full border border-[var(--leaf-line)] bg-[var(--card)] px-2.5 py-1 text-[13.5px] text-[var(--ink-2)]">
                  {new Date(`${day}T12:00`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric' })}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </dialog>
  )
}

function Tile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col-reverse rounded-[16px] bg-[var(--sunk)] px-2 py-3 text-center">
      <dt className="mt-1 text-[12px] leading-tight text-[var(--ink-3)]">{label}</dt>
      <dd className="text-[16px] font-semibold leading-tight tracking-[-0.01em]">{children}</dd>
    </div>
  )
}

function EmptyPanel() {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 overflow-y-auto px-6 py-8 text-center">
      <span className="grid h-[88px] w-[88px] place-items-center rounded-full bg-[var(--leaf-soft)] text-[var(--leaf)]">
        <Sprout size={44} strokeWidth={1.7} />
      </span>
      <h2 id="my-plant-title" className="text-[28px] font-semibold leading-tight tracking-[-0.02em]">
        Nothing planted yet
      </h2>
      <p className="max-w-[34ch] text-[15px] leading-relaxed text-[var(--ink-2)]">
        Pick a plant in the garden and press <b>I planted this</b>. It is kept here with when to water it next. Plants from another
        device go in on the left, by their links.
      </p>
      <a
        href="#/plant"
        className="flex min-h-[50px] w-full max-w-[320px] items-center justify-center rounded-full bg-[var(--leaf)] px-6 text-[16px] font-semibold text-[var(--on-leaf)] transition-colors hover:bg-[var(--leaf-bright)]"
      >
        Choose a plant in the garden
      </a>
    </div>
  )
}

// every plant's link in one box, each copied with a click, or all of them together
function AllLinks({ records, now }: { records: Planted[]; now: number }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [copied, setCopied] = useState<string | null>(null)

  const copy = async (text: string, key: string) => {
    await navigator.clipboard.writeText(text)
    setCopied(key)
    window.setTimeout(() => setCopied((value) => (value === key ? null : value)), 1600)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => dialogRef.current!.showModal()}
        aria-haspopup="dialog"
        className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-[var(--leaf-line)] px-3 text-[12.5px] font-semibold text-[var(--leaf)] transition-colors hover:bg-[var(--leaf-soft)]"
      >
        <Link2 size={14} strokeWidth={2} />
        All links
      </button>

      {/* a click on the backdrop lands on the dialog itself and closes it */}
      <dialog
        ref={dialogRef}
        aria-labelledby="all-links-title"
        onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
        className="plant-disclaimer plant-tall all-links"
      >
        <div className="flex items-center gap-3 border-b border-[var(--line)] py-3 pl-5 pr-3.5">
          <h2 id="all-links-title" className="flex-1 text-[19px] font-semibold tracking-[-0.02em]">
            All links
          </h2>
          <button
            type="button"
            onClick={() => copy(records.map(linkOf).join('\n'), 'all')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-4 text-[13.5px] font-semibold transition-colors ${copied === 'all' ? 'bg-[var(--leaf-soft)] text-[var(--leaf)]' : 'bg-[var(--leaf)] text-[var(--on-leaf)] hover:bg-[var(--leaf-bright)]'}`}
          >
            {copied === 'all' ? <Check size={15} strokeWidth={2.2} /> : <Copy size={15} strokeWidth={2} />}
            {copied === 'all' ? 'Copied' : 'Copy all'}
          </button>
          <button type="button" onClick={() => dialogRef.current!.close()} aria-label="Close" className="plant-close">
            <X size={18} strokeWidth={2} />
          </button>
        </div>
        <ul className="min-h-0 flex-1 divide-y divide-[var(--line)] overflow-y-auto overscroll-contain px-5 py-2">
          {records.map((record) => {
            const key = keyOf(record)
            const link = linkOf(record)
            return (
              <li key={key} className="flex items-center gap-3 py-2.5">
                <span className="flex w-[150px] shrink-0 flex-col leading-[1.25]">
                  <span className="truncate text-[14px] font-semibold">{record.name}</span>
                  <span className="text-[12px] text-[var(--ink-3)]">
                    {FORM_LABEL[record.form]} · day {daysSince(record.planted, now) + 1}
                  </span>
                </span>
                <input readOnly value={link} onFocus={(event) => event.target.select()} aria-label={`Link to ${record.name}`} className="planted-field min-w-0 flex-1 font-tech text-[12px]" />
                <button type="button" onClick={() => copy(link, key)} aria-label={`Copy the link to ${record.name}`} className={`plant-arrow ${copied === key ? 'is-next' : ''}`}>
                  {copied === key ? <Check size={17} strokeWidth={2.2} /> : <Copy size={17} strokeWidth={2} />}
                </button>
              </li>
            )
          })}
        </ul>
      </dialog>
    </>
  )
}

// links from another device, one or many, pasted in and added together
function Import({ records, keep }: PanelProps) {
  const [pasted, setPasted] = useState('')
  const [added, setAdded] = useState<number | null>(null)
  // every link in the pasted text counts, however many and however they are separated
  const found = parseLinks(pasted)
  const plants = (n: number) => `${n} ${n === 1 ? 'plant' : 'plants'}`

  const add = () => {
    keep(found.reduce(upsert, records), found[found.length - 1])
    setAdded(found.length)
    setPasted('')
  }

  return (
    <section aria-labelledby="planted-import-title" className="plant-steps">
      <div className="flex items-center gap-2.5 py-2 pl-3 pr-2">
        <Link2 size={17} strokeWidth={2} className="text-[var(--leaf)]" />
        <h2 id="planted-import-title" className="flex-1 text-[16px] font-semibold tracking-[-0.02em]">
          Add from links
        </h2>
      </div>
      <div className="px-2 pb-2">
        <p className="mb-2 text-[12.5px] leading-snug text-[var(--ink-3)]">
          Copied plant links on another device? Paste them here, one or many, and add them all at once.
        </p>
        <label htmlFor="planted-paste" className="sr-only">
          Plant links
        </label>
        <textarea
          id="planted-paste"
          rows={3}
          value={pasted}
          onChange={(event) => {
            setPasted(event.target.value)
            setAdded(null)
          }}
          placeholder="Paste one or more links"
          className="planted-field w-full resize-none"
        />
        <button
          type="button"
          onClick={add}
          disabled={found.length === 0}
          className="mt-2 flex min-h-[42px] w-full items-center justify-center rounded-full bg-[var(--leaf)] text-[14px] font-semibold text-[var(--on-leaf)] transition-colors hover:bg-[var(--leaf-bright)] disabled:opacity-40 disabled:hover:bg-[var(--leaf)]"
        >
          {found.length ? `Add ${plants(found.length)}` : 'Add to my plants'}
        </button>
        {pasted.trim() && found.length === 0 && (
          <p role="status" className="mt-2 text-[12.5px] leading-snug text-[var(--heat)]">
            No plant links found in what you pasted.
          </p>
        )}
        {added !== null && (
          <p role="status" className="mt-2 text-[12.5px] leading-snug text-[var(--leaf)]">
            {plants(added)} added.
          </p>
        )}
      </div>
    </section>
  )
}
