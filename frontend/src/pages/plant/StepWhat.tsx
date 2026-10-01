import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { CircleAlert, Loader2 } from 'lucide-react'

import { SearchBox } from '@/components/ui/SearchBox'
import { COUNCILS } from '@/data/councils'
import { SPACES } from '@/data/plantGuide'
import { prefersReducedMotion } from '@/library/animation'
import { findPlants } from '@/library/api'
import { lookupCouncils, suggestLocalities } from '@/library/search/councilSearch'
import type { Council, GardenSpace, PlantSuggestion } from '@/types'

type Search = { kind: 'idle' } | { kind: 'loading' } | { kind: 'failed' } | { kind: 'done'; plants: PlantSuggestion[] }

interface Choice {
  place: string
  councils: Council[]
}

interface StepWhatProps {
  hidden: boolean
  space: GardenSpace | null
  hoverSpace: GardenSpace | null
  council: Council | null
  onSpace: (space: GardenSpace) => void
  onHoverSpace: (space: GardenSpace | null) => void
  onCouncil: (council: Council | null) => void
  onFound: () => void
}

const DESCRIPTION_MAX = 500

export function StepWhat({ hidden, space, hoverSpace, council, onSpace, onHoverSpace, onCouncil, onFound }: StepWhatProps) {
  const [typed, setTyped] = useState('')
  const [place, setPlace] = useState<string | null>(null)
  const [choice, setChoice] = useState<Choice | null>(null)
  const [councilError, setCouncilError] = useState<string | null>(null)
  const [spaceError, setSpaceError] = useState(false)
  const [nearLines, setNearLines] = useState(false)
  const [underPower, setUnderPower] = useState(false)
  const [description, setDescription] = useState('')
  const [fullList, setFullList] = useState(false)
  const [search, setSearch] = useState<Search>({ kind: 'idle' })
  const resultsRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (search.kind === 'done' || search.kind === 'failed')
      resultsRef.current!.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }, [search])

  const pick = (picked: Council, from: string) => {
    onCouncil(picked)
    setPlace(from)
    setChoice(null)
  }

  // the same suburb or postcode lookup as the Councils page
  const resolve = (query: string): Council | null => {
    setCouncilError(null)
    setChoice(null)
    const result = lookupCouncils(query)
    switch (result.kind) {
      case 'empty':
        setCouncilError('Enter your suburb or postcode, for example Sunshine or 3020.')
        return null
      case 'unknown':
        setCouncilError(
          `We could not match "${result.query}" to a suburb in the ${COUNCILS.length} Greater Melbourne councils this site covers.`,
        )
        return null
      case 'found':
        if (result.councils.length > 1) {
          setChoice(result)
          return null
        }
        pick(result.councils[0], result.place)
        return result.councils[0]
    }
  }

  const find = async () => {
    const target = council ?? resolve(typed)
    if (!space) {
      setSpaceError(true)
      if (target) document.getElementById('plant-space-bed')!.focus()
    }
    if (!target || !space) return

    setSearch({ kind: 'loading' })
    try {
      const plants = await findPlants({
        councilId: target.id,
        space,
        nearServiceLines: space !== 'pots' && nearLines,
        underPowerLines: space !== 'pots' && underPower,
        description: description.trim(),
        includeExotics: fullList,
      })
      setSearch({ kind: 'done', plants })
      if (plants.length) onFound()
    } catch {
      setSearch({ kind: 'failed' })
    }
  }

  return (
    <section hidden={hidden} className="space-y-5">
      <p className="text-[14.5px] leading-relaxed text-[var(--ink-2)]">
        Tell us about the space you have. Plants come from your council's own guide.
      </p>

      <div className="space-y-2">
        <p className="text-[14px] font-semibold">Your suburb or postcode</p>
        <SearchBox
          placeholder="Suburb or postcode"
          action="Find my council"
          invalid={!!councilError}
          suggest={suggestLocalities}
          onSearch={resolve}
          onChange={(query) => {
            setTyped(query)
            setCouncilError(null)
            setChoice(null)
            if (council) onCouncil(null)
          }}
        />
        {council && place && (
          <p className="fade-up text-[13px] text-[var(--ink-2)]">
            {place} is in <strong className="font-semibold text-[var(--leaf)]">{council.name}</strong>.
          </p>
        )}
        {choice && (
          <div className="fade-up space-y-2.5 rounded-[var(--r-sm)] border border-[var(--line)] bg-[var(--field)] px-3.5 py-3">
            <p className="text-[13px] text-[var(--ink-2)]">
              {choice.place} sits in {choice.councils.length} councils. Choose the one on your rates notice or bin.
            </p>
            <div className="flex flex-wrap gap-2">
              {choice.councils.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => pick(option, choice.place)}
                  className="rounded-full border border-[var(--line)] bg-[var(--card)] px-4 py-2 text-[14px] font-medium transition-colors hover:border-[var(--leaf-line)] hover:text-[var(--leaf)]"
                >
                  {option.name}
                </button>
              ))}
            </div>
          </div>
        )}
        {councilError && <FieldError>{councilError}</FieldError>}
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-2 text-[14px] font-semibold">Where will it grow?</legend>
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
            />
            <span className="text-[14.5px] font-semibold">{option.title}</span>
            <span className="text-[12.5px] text-[var(--ink-3)]">{option.sub}</span>
          </label>
        ))}
        {spaceError && !space && <FieldError>Choose where it will grow first.</FieldError>}
      </fieldset>

      {space !== 'pots' && (
        <fieldset className="space-y-1">
          <legend className="mb-2 text-[14px] font-semibold">Anything underground or overhead?</legend>
          <Check checked={nearLines} onChange={setNearLines}>
            Near my home's service lines
          </Check>
          <Check checked={underPower} onChange={setUnderPower}>
            Under power lines
          </Check>
          <p className="text-[12.5px] text-[var(--ink-3)]">Ticking either one limits results to small plants or pots.</p>
        </fieldset>
      )}

      <div className="space-y-2">
        <label htmlFor="plant-description" className="block text-[14px] font-semibold">
          Describe your spot <span className="ml-1 text-[12.5px] font-normal text-[var(--ink-3)]">Optional</span>
        </label>
        <textarea
          id="plant-description"
          rows={4}
          maxLength={DESCRIPTION_MAX}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="e.g. Faces north, full sun after lunch, clay soil, the dog digs, would like something for small birds"
          className="min-h-[96px] w-full resize-y rounded-[14px] border border-[var(--line)] bg-[var(--field)] px-3.5 py-2.5 text-[15px] placeholder:text-[var(--ink-3)] focus:outline focus:outline-2 focus:outline-offset-1 focus:outline-[color:var(--leaf)]"
        />
        <div className="flex items-start justify-between gap-3">
          <p className="text-[12.5px] text-[var(--ink-3)]">
            Sent to an AI service for this recommendation only. We don't save it. Don't include your address or name.
          </p>
          <span className="shrink-0 font-tech text-[12px] text-[var(--ink-3)]">
            {description.length} / {DESCRIPTION_MAX}
          </span>
        </div>
      </div>

      <label className="relative flex cursor-pointer items-center gap-3 text-[14px] font-semibold">
        <input
          type="checkbox"
          checked={fullList}
          onChange={(event) => setFullList(event.target.checked)}
          className="absolute h-px w-px opacity-0"
        />
        <span className="plant-switch-track" aria-hidden="true" />
        <span>
          Show full list
          <span className="block text-[12.5px] font-normal text-[var(--ink-3)]">Include plants that aren't local natives</span>
        </span>
      </label>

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
          <div className="fade-up space-y-2.5 rounded-[var(--r-sm)] border border-[rgb(217_45_32/30%)] bg-[rgb(217_45_32/5%)] px-3.5 py-3">
            <p className="flex items-start gap-2 text-[13.5px] text-[var(--heat)]">
              <CircleAlert size={15} strokeWidth={2} className="mt-[3px] shrink-0" />
              We couldn't get plant suggestions right now.
            </p>
            <button
              type="button"
              onClick={find}
              className="min-h-[40px] rounded-full border border-[var(--line)] bg-[var(--card)] px-4 text-[14px] font-semibold transition-colors hover:border-[var(--leaf-line)] hover:text-[var(--leaf)]"
            >
              Try again
            </button>
          </div>
        )}
        {search.kind === 'done' && !search.plants.length && (
          <p className="fade-up rounded-xl bg-[var(--sunk)] px-3 py-2.5 text-[13px] text-[var(--ink-2)]">
            No plants match these choices. Try another space, or show the full list.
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
    <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 text-[14px]">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-[18px] w-[18px] accent-[var(--leaf)]"
      />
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
