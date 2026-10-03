import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { CircleAlert, Loader2, X } from 'lucide-react'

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
}

const DESCRIPTION_MAX = 500

export function StepWhat({ hidden, space, hoverSpace, onSpace, onHoverSpace, onFound }: StepWhatProps) {
  const [spaceError, setSpaceError] = useState(false)
  const [nearLines, setNearLines] = useState(false)
  const [underPower, setUnderPower] = useState(false)
  const [description, setDescription] = useState('')
  const [search, setSearch] = useState<Search>({ kind: 'idle' })
  const resultsRef = useRef<HTMLDivElement>(null)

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

    setSearch({ kind: 'loading' })
    try {
      const plants = await findPlants({
        space,
        nearServiceLines: space !== 'pots' && nearLines,
        underPowerLines: space !== 'pots' && underPower,
        description: description.trim(),
      })
      setSearch({ kind: 'done', plants })
      if (plants.length) onFound()
    } catch {
      setSearch({ kind: 'failed' })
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
            <Check checked={nearLines} onChange={setNearLines}>
              Near service lines
            </Check>
            <Check checked={underPower} onChange={setUnderPower}>
              Under power lines
            </Check>
          </div>
          <p className="mt-2 text-[12.5px] text-[var(--ink-3)]">Either one limits results to small plants or pots.</p>
        </fieldset>
      )}

      <div>
        <label htmlFor="plant-description" className="mb-2 block text-[15px] font-semibold">
          Describe your spot <span className="ml-1 text-[12.5px] font-normal text-[var(--ink-3)]">Optional</span>
        </label>
        <textarea
          id="plant-description"
          rows={3}
          maxLength={DESCRIPTION_MAX}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="e.g. Faces north, clay soil, full sun after lunch, would like something for small birds"
          className="w-full resize-none rounded-[14px] border border-[var(--line)] bg-[var(--field)] px-3.5 py-2.5 text-[15px] placeholder:text-[var(--ink-3)] focus:outline focus:outline-2 focus:outline-offset-1 focus:outline-[color:var(--leaf)]"
        />
        <div className="mt-1.5 flex items-start justify-between gap-3 text-[12.5px] text-[var(--ink-3)]">
          <p>Sent to an AI service for this search only, never saved. Leave out your address and name.</p>
          <span className="shrink-0 font-tech text-[12px]">
            {description.length} / {DESCRIPTION_MAX}
          </span>
        </div>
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
        {search.kind === 'done' && search.plants.map((plant) => <PlantCard key={plant.id} plant={plant} />)}
      </div>
    </section>
  )
}

function FieldError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="fade-up flex items-start gap-2 text-[13px] font-medium text-[var(--heat)]">
      <CircleAlert size={14} strokeWidth={2} className="mt-[3px] shrink-0" />
      {children}
    </p>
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

function PlantCard({ plant }: { plant: PlantSuggestion }) {
  return (
    <article className="fade-up rounded-[18px] border border-[var(--line)] bg-[var(--card)] p-4">
      <h3 className="text-[16px] font-semibold tracking-[-0.02em]">{plant.commonName}</h3>
      <p className="text-[13px] italic text-[var(--ink-3)]">{plant.scientificName}</p>
      <dl className="mt-3 space-y-2">
        <Row label="Mature size">{plant.matureSize}</Row>
        <Row label="Light and soil">{plant.lightAndSoil}</Row>
        <Row label="Wildlife">{plant.wildlife}</Row>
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
        <Row label="Planting window">{plant.plantingWindow}</Row>
        <Row label="Source">
          <a href={plant.sourceUrl} target="_blank" rel="noreferrer" className="text-[var(--leaf)] underline underline-offset-2">
            {plant.source}
          </a>
        </Row>
      </dl>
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
