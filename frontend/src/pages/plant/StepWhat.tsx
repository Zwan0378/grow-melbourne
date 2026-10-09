import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Check as CheckIcon, ChevronDown, ChevronRight, CircleAlert, Info, Loader2, TriangleAlert, X } from 'lucide-react'

import { SPACES } from '@/data/plantGuide'
import { prefersReducedMotion } from '@/library/animation'
import { findPlants } from '@/library/api'
import type { GardenSpace, PlantSuggestion } from '@/types'

type Search = { kind: 'idle' } | { kind: 'loading' } | { kind: 'failed' } | { kind: 'done'; plants: PlantSuggestion[] }

interface StepWhatProps {
  hidden: boolean
  space: GardenSpace | null
  hoverSpace: GardenSpace | null
  onSpace: (space: GardenSpace | null) => void
  onHoverSpace: (space: GardenSpace | null) => void
  onFound: () => void
  // the reader has put one of the suggestions in; true once it is on the list
  onPlanted: (plant: PlantSuggestion) => void
  planted: (plant: PlantSuggestion) => boolean
}

const DESCRIPTION_MIN = 10
const DESCRIPTION_MAX = 500

// fixed wording from the plant data review, shown whenever the box is ticked: a short line, with the full note a click away
const NOTICES = {
  nearLines: {
    short: 'Lower-risk picks only. Check clearances with the pipe owner first.',
    full: "These are lower-risk candidates for consideration near water or sewer pipes. Locate the services and confirm the local asset owner's planting clearances first. Root depth and freedom from pipe damage are not guaranteed. Gas, electrical and unidentified services require their owner's advice. Do not assume planting directly over a pipe is allowed.",
  },
  underPower: {
    short: 'Low-height picks only. Confirm the clearance with your electricity distributor.',
    full: "These plants meet a preliminary low-height screen. Confirm the electricity distributor's planting rules and the actual clearance at your site.",
  },
}

export function StepWhat({ hidden, space, hoverSpace, onSpace, onHoverSpace, onFound, onPlanted, planted }: StepWhatProps) {
  const [spaceError, setSpaceError] = useState(false)
  const [nearLines, setNearLines] = useState(false)
  const [underPower, setUnderPower] = useState(false)
  const [description, setDescription] = useState('')
  const [descriptionError, setDescriptionError] = useState(false)
  const [search, setSearch] = useState<Search>({ kind: 'idle' })
  const resultsRef = useRef<HTMLDivElement>(null)
  // results belong to the conditions they were asked for; changing one drops them and any answer still on its way
  const findRef = useRef(0)
  const invalidate = () => {
    findRef.current += 1
    setSearch({ kind: 'idle' })
  }
  // the space can also change from the garden, so watch the prop rather than the radio buttons
  const [seenSpace, setSeenSpace] = useState(space)
  if (seenSpace !== space) {
    setSeenSpace(space)
    setSearch({ kind: 'idle' })
  }
  useEffect(() => {
    findRef.current += 1
  }, [space])

  useEffect(() => {
    if (search.kind === 'done' || search.kind === 'failed')
      resultsRef.current!.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }, [search])

  const find = async () => {
    if (!space) {
      setSpaceError(true)
      document.getElementById('plant-space-bed')!.focus()
      return
    }
    if (description.trim().length < DESCRIPTION_MIN) {
      setDescriptionError(true)
      document.getElementById('plant-description')!.focus()
      return
    }

    const run = ++findRef.current
    setSearch({ kind: 'loading' })
    try {
      const plants = await findPlants({
        space,
        nearServiceLines: space !== 'pots' && nearLines,
        underPowerLines: space !== 'pots' && underPower,
        description: description.trim(),
      })
      if (run !== findRef.current) return
      setSearch({ kind: 'done', plants })
      if (plants.length) onFound()
    } catch {
      if (run === findRef.current) setSearch({ kind: 'failed' })
    }
  }

  return (
    <section hidden={hidden} className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-[15px] font-semibold">Where will it grow?</legend>
        <div className="grid grid-cols-3 gap-2">
          {SPACES.map((option) => (
            <label
              key={option.id}
              className={`plant-option ${hoverSpace === option.id ? 'is-hover' : ''}`}
              onPointerEnter={() => onHoverSpace(option.id)}
              onPointerLeave={() => onHoverSpace(null)}
              onFocus={() => onHoverSpace(option.id)}
              onBlur={() => onHoverSpace(null)}
            >
              <input
                id={`plant-space-${option.id}`}
                type="radio"
                name="plant-space"
                value={option.id}
                checked={space === option.id}
                onChange={() => {
                  setSpaceError(false)
                  onSpace(option.id)
                }}
                // a second click on the chosen space clears it
                onClick={() => space === option.id && onSpace(null)}
              />
              <span className="text-[14px] font-semibold leading-tight">{option.title}</span>
              <span className="text-[12px] leading-tight text-[var(--ink-3)]">{option.sub}</span>
            </label>
          ))}
        </div>
        {spaceError && !space && <FieldError>Choose where it will grow first.</FieldError>}
      </fieldset>

      {space !== 'pots' && (
        <fieldset>
          <legend className="mb-2 text-[15px] font-semibold">Anything underground or overhead?</legend>
          <div className="flex flex-wrap gap-2">
            <Check
              checked={nearLines}
              onChange={(next) => {
                invalidate()
                setNearLines(next)
              }}
            >
              Near service lines
            </Check>
            <Check
              checked={underPower}
              onChange={(next) => {
                invalidate()
                setUnderPower(next)
              }}
            >
              Under power lines
            </Check>
          </div>
          <p className="mt-2 text-[12.5px] text-[var(--ink-3)]">Either one limits results to small plants or pots.</p>
          {nearLines && <Notice short={NOTICES.nearLines.short}>{NOTICES.nearLines.full}</Notice>}
          {underPower && <Notice short={NOTICES.underPower.short}>{NOTICES.underPower.full}</Notice>}
        </fieldset>
      )}

      <div>
        <label htmlFor="plant-description" className="mb-2 block text-[15px] font-semibold">
          Describe your spot
        </label>
        <textarea
          id="plant-description"
          rows={3}
          required
          maxLength={DESCRIPTION_MAX}
          value={description}
          aria-invalid={descriptionError}
          onChange={(event) => {
            invalidate()
            setDescriptionError(false)
            setDescription(event.target.value)
          }}
          placeholder="e.g. Faces north, clay soil, full sun after lunch, would like something for small birds"
          className="w-full resize-none rounded-[14px] border border-[var(--line)] bg-[var(--field)] px-3.5 py-2.5 text-[15px] placeholder:text-[var(--ink-3)] focus:outline focus:outline-2 focus:outline-offset-1 focus:outline-[color:var(--leaf)]"
        />
        <div className="mt-1.5 flex items-start justify-between gap-3 text-[12.5px] text-[var(--ink-3)]">
          <p>Sent to an AI service to pick the plants. Leave out your address and name.</p>
          <span className="shrink-0 font-tech text-[12px]">
            {description.length} / {DESCRIPTION_MAX}
          </span>
        </div>
        {descriptionError && <FieldError className="mt-2">Describe your spot in at least {DESCRIPTION_MIN} characters.</FieldError>}
      </div>

      <button
        type="button"
        onClick={find}
        disabled={search.kind === 'loading'}
        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[var(--leaf)] px-6 text-[15px] font-semibold text-[var(--on-leaf)] transition-colors hover:bg-[var(--leaf-bright)] disabled:bg-[var(--leaf-bright)]"
      >
        {search.kind === 'loading' && <Loader2 size={16} strokeWidth={2} className="motion-safe:animate-spin" />}
        {search.kind === 'loading' ? 'Finding plants…' : 'Find plants'}
      </button>

      <div ref={resultsRef} aria-live="polite" className="scroll-mt-4 space-y-2.5">
        {search.kind === 'failed' && (
          <div className="fade-up flex items-center gap-2 rounded-[var(--r-sm)] border border-[rgb(217_45_32/30%)] bg-[rgb(217_45_32/5%)] py-2 pl-3.5 pr-2">
            <CircleAlert size={15} strokeWidth={2} className="shrink-0 text-[var(--heat)]" />
            <p className="flex-1 text-[13.5px] text-[var(--heat)]">We couldn't get plant suggestions right now.</p>
            <button
              type="button"
              onClick={() => setSearch({ kind: 'idle' })}
              aria-label="Dismiss"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[var(--heat)] transition-colors hover:bg-[rgb(217_45_32/10%)]"
            >
              <X size={16} strokeWidth={2} />
            </button>
          </div>
        )}
        {search.kind === 'done' && !search.plants.length && (
          <p className="fade-up rounded-xl bg-[var(--sunk)] px-3 py-2.5 text-[13px] text-[var(--ink-2)]">
            No plants match these choices. Try another space.
          </p>
        )}
        {search.kind === 'done' &&
          search.plants.map((plant, index) => (
            <PlantCard key={plant.id} plant={plant} rank={index + 1} planted={planted(plant)} onPlanted={() => onPlanted(plant)} />
          ))}
      </div>
    </section>
  )
}

function FieldError({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <p role="alert" className={`fade-up flex items-start gap-2 text-[13px] font-medium text-[var(--heat)] ${className}`}>
      <CircleAlert size={14} strokeWidth={2} className="mt-[3px] shrink-0" />
      {children}
    </p>
  )
}

function Notice({ short, children }: { short: string; children: ReactNode }) {
  const [more, setMore] = useState(false)
  return (
    <div className="fade-up mt-2">
      <button type="button" onClick={() => setMore((value) => !value)} aria-expanded={more} className="plant-notice">
        <TriangleAlert size={15} strokeWidth={2} className="mt-[2px] shrink-0 text-[var(--score-mid)]" />
        <span className="min-w-0 flex-1">{short}</span>
        <ChevronDown size={16} strokeWidth={2} className="plant-notice-chevron mt-[1px] shrink-0 text-[var(--ink-3)]" />
      </button>
      {more && (
        <p role="note" className="fade-up mt-1.5 rounded-[14px] bg-[var(--sunk)] px-3.5 py-2.5 text-[13px] leading-snug text-[var(--ink-2)]">
          {children}
        </p>
      )}
    </div>
  )
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (on: boolean) => void; children: ReactNode }) {
  return (
    <label className="plant-pill">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {children}
    </label>
  )
}

// the picks come back in the model's order, so the first is the best fit; the rest of the facts open on request
function PlantCard({ plant, rank, planted, onPlanted }: { plant: PlantSuggestion; rank: number; planted: boolean; onPlanted: () => void }) {
  const [more, setMore] = useState(false)
  return (
    <article className="fade-up rounded-[18px] border border-[var(--line)] bg-[var(--card)] p-4">
      <div className="flex items-start gap-3">
        <span aria-label={`Pick ${rank}`} className="step-num">
          {rank}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[16px] font-semibold tracking-[-0.02em]">{plant.commonName}</h3>
          <p className="text-[13px] italic text-[var(--ink-3)]">{plant.scientificName}</p>
        </div>
        <button
          type="button"
          onClick={() => setMore((value) => !value)}
          aria-expanded={more}
          aria-label={more ? 'Hide the details' : 'Light, soil, wildlife, planting window and source'}
          className={`plant-arrow ${more ? 'is-on' : ''}`}
        >
          <Info size={18} strokeWidth={2} />
        </button>
      </div>
      <dl className="mt-3 space-y-2">
        <Row label="Mature size">{plant.matureSize}</Row>
        <Row
          label={
            <>
              Why it suits you
              <span className="ml-1 rounded-full border border-[var(--leaf-line)] px-1.5 font-tech text-[10px] text-[var(--leaf)]">
                AI
              </span>
            </>
          }
        >
          {plant.reason}
        </Row>
      </dl>
      {more && (
        <dl className="fade-up mt-3 space-y-2 rounded-[14px] bg-[var(--sunk)] px-3.5 py-3">
          <Row label="Light and soil">{plant.lightAndSoil}</Row>
          <Row label="Wildlife">{plant.wildlife}</Row>
          <Row label="Planting window">{plant.plantingWindow}</Row>
          <Row label="Source">
            <a href={plant.sourceUrl} target="_blank" rel="noreferrer" className="text-[var(--leaf)] underline underline-offset-2">
              {plant.source}
            </a>
          </Row>
        </dl>
      )}
      {planted ? (
        // once on the list the button becomes a status with the way to the list beside it
        <div className="mt-3 flex min-h-[40px] overflow-hidden rounded-full border border-[var(--leaf-line)] bg-[var(--leaf-soft)] text-[14px] font-semibold text-[var(--leaf)]">
          <span className="flex flex-1 items-center justify-center gap-2">
            <CheckIcon size={15} strokeWidth={2.2} />
            On your list
          </span>
          <a href="#/plant/mine" className="flex items-center gap-0.5 border-l border-[var(--leaf-line)] pl-3.5 pr-3 transition-colors hover:bg-[var(--card)]">
            Open
            <ChevronRight size={15} strokeWidth={2.2} />
          </a>
        </div>
      ) : (
        <button
          type="button"
          onClick={onPlanted}
          className="mt-3 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-full border border-[var(--leaf-line)] bg-[var(--card)] text-[14px] font-semibold text-[var(--leaf)] transition-colors hover:border-[var(--leaf)]"
        >
          I planted this
        </button>
      )}
    </article>
  )
}

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[116px_minmax(0,1fr)] gap-2.5">
      <dt className="text-[12px] text-[var(--ink-3)]">{label}</dt>
      <dd className="text-[12.5px] text-[var(--ink-2)]">{children}</dd>
    </div>
  )
}
