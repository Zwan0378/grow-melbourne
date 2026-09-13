// Left panel for the Grey-to-Green mode: address search, the neighbourhood grade,
// the legend, and the streets with the least cover.
import { useState, type FormEvent, type ReactNode } from 'react'
import { CircleAlert, MapPin, Search } from 'lucide-react'

import { GREEN_AREAS } from '@/data/greenAreas'
import { gradeColour, gradeLabel } from '@/library/map'
import type { GreenArea, GreenStreets, NeighbourhoodGreen, Suburb } from '@/types'

type StreetFeature = GreenStreets['features'][number]

export type GreenState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'area'; area: GreenArea }
  | { kind: 'covered'; address: string; score: NeighbourhoodGreen; worst: StreetFeature[] }
  | { kind: 'outside'; address: string; suburb: Suburb | null }
  | { kind: 'noAddress'; query: string }
  | { kind: 'down' }

interface GreenPanelProps {
  state: GreenState
  highlighted: number | null
  onSearch: (query: string) => void
  onPilot: (area: GreenArea) => void
  onStreet: (feature: StreetFeature) => void
}

const CHIP =
  'inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--card)] px-3.5 py-2 text-[13.5px] font-medium transition-colors hover:border-[var(--leaf-line)] hover:text-[var(--leaf)] before:h-1.5 before:w-1.5 before:rounded-full before:bg-[var(--leaf-bright)] before:content-[""]'

function title(area: string) {
  return area.charAt(0).toUpperCase() + area.slice(1)
}

export function GreenPanel({ state, highlighted, onSearch, onPilot, onStreet }: GreenPanelProps) {
  const [query, setQuery] = useState('')

  const submit = (event: FormEvent) => {
    event.preventDefault()
    onSearch(query)
  }

  const pilots = (
    <div className="mt-3 flex flex-wrap gap-2">
      {GREEN_AREAS.map((area) => (
        <button key={area.area} type="button" onClick={() => onPilot(area)} className={CHIP}>
          {title(area.area)}
        </button>
      ))}
    </div>
  )

  return (
    <>
      <div className="shrink-0 border-b border-[var(--line)] px-5 pb-4 pt-5 max-lg:pt-0">
        <p className="label max-lg:hidden">Grey-to-Green</p>
        <h1 className="mt-1.5 text-[19px] font-semibold leading-snug tracking-[-0.02em] max-lg:hidden">
          How green are the streets around you?
        </h1>
        <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--ink-3)]">
          Search an address to grade the streets within 200 m by their tree cover.
        </p>

        <form
          onSubmit={submit}
          className="mt-4 flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--field)] py-1 pl-4 pr-1.5 transition-colors focus-within:border-[var(--leaf-line)]"
        >
          <Search size={15} strokeWidth={1.75} className="shrink-0 text-[var(--ink-3)]" />
          <label htmlFor="address" className="sr-only">
            Street address
          </label>
          <input
            id="address"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Your street address"
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent py-2 text-[14px] outline-none placeholder:text-[var(--ink-3)]"
          />
          <button
            type="submit"
            disabled={state.kind === 'loading'}
            className="shrink-0 rounded-full bg-[var(--leaf)] px-4 py-2 text-[13.5px] font-medium text-[var(--on-leaf)] transition-transform hover:scale-[1.03] disabled:opacity-60"
          >
            {state.kind === 'loading' ? 'Checking…' : 'Analyse'}
          </button>
        </form>

        {state.kind === 'noAddress' && (
          <Message>We could not find "{state.query}". Try the street number, street and suburb.</Message>
        )}
        {state.kind === 'down' && <Message>The address service is not responding. Try again in a moment.</Message>}
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-5 py-4">
        {state.kind === 'covered' && (
          <>
            <div className="grid grid-cols-[88px_1fr] items-center gap-4 rounded-[20px] bg-[var(--sunk)] p-4">
              <div
                className="grid h-[88px] w-[88px] place-items-center rounded-full text-white"
                style={{ background: gradeColour(state.score.grade) }}
              >
                <div className="text-center">
                  <span className="block text-[32px] font-semibold leading-none tracking-[-0.04em]">
                    {state.score.grade}
                  </span>
                  <span className="mt-0.5 block text-[10.5px] font-medium uppercase tracking-[0.08em] opacity-90">
                    of 5
                  </span>
                </div>
              </div>
              <div>
                <h2 className="text-[17px] font-semibold leading-tight tracking-[-0.02em]">
                  {gradeLabel(state.score.grade)}
                </h2>
                <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--ink-2)]">
                  {state.score.streets_considered} street segments within {Math.round(state.score.radius_m)} m,
                  graded on the tree cover along each one.
                </p>
              </div>
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-[12.5px] text-[var(--ink-3)]">
              <MapPin size={13} strokeWidth={2} className="shrink-0" />
              <span className="truncate">{state.address}</span>
            </p>
            <Legend />
            <p className="label mt-6">Streets with the least cover</p>
            <ul className="mt-2 space-y-0.5">
              {state.worst.map((feature) => (
                <li key={feature.properties.osm_id}>
                  <button
                    type="button"
                    onClick={() => onStreet(feature)}
                    className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-[13.5px] transition-colors hover:bg-[var(--leaf-soft)] ${
                      highlighted === feature.properties.osm_id ? 'bg-[var(--leaf-soft)]' : ''
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: gradeColour(feature.properties.grade) }}
                    />
                    <span className="min-w-0 flex-1 truncate">{feature.properties.name}</span>
                    <span className="text-[12px] text-[var(--ink-3)]">Grade {feature.properties.grade}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        {state.kind === 'outside' && (
          <>
            <div className="rounded-2xl bg-[rgba(242,183,5,.12)] px-4 py-3 text-[13px] leading-relaxed text-[var(--warn-ink)]">
              Street data is not built for this address yet.
              {state.suburb && ` ${state.suburb.name} is outside the pilot areas.`}
            </div>
            {state.suburb && (
              <div className="mt-3 grid grid-cols-[auto_1fr] items-center gap-3 rounded-[18px] bg-[var(--sunk)] px-4 py-3.5">
                <span className="text-[28px] font-semibold tracking-[-0.03em] text-[var(--leaf)]">
                  {state.suburb.canopy}%
                </span>
                <span className="text-[12.5px] leading-relaxed text-[var(--ink-2)]">
                  of {state.suburb.name} is under tree canopy, against the City of {state.suburb.council.name} target
                  of {state.suburb.goal}% by {state.suburb.council.goalYear}.
                </span>
              </div>
            )}
            <p className="mt-3 flex items-center gap-1.5 text-[12.5px] text-[var(--ink-3)]">
              <MapPin size={13} strokeWidth={2} className="shrink-0" />
              <span className="truncate">{state.address}</span>
            </p>
            <p className="mt-5 text-[13.5px] text-[var(--ink-2)]">See how a graded area looks:</p>
            {pilots}
          </>
        )}

        {state.kind === 'area' && (
          <>
            <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">
              {title(state.area.area)} pilot area, {state.area.streetCount.toLocaleString()} street segments graded.
              Search an address inside it for a neighbourhood grade.
            </p>
            <Legend />
          </>
        )}

        {(state.kind === 'idle' || state.kind === 'noAddress' || state.kind === 'down' || state.kind === 'loading') && (
          <>
            <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">
              Street-level data is built one area at a time. {GREEN_AREAS.length} pilot areas are ready:
            </p>
            {pilots}
            <Legend />
          </>
        )}
      </div>
    </>
  )
}

function Message({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="fade-up mt-3 flex items-start gap-2 text-[13px] leading-relaxed text-[var(--heat)]">
      <CircleAlert size={14} strokeWidth={2} className="mt-[3px] shrink-0" />
      <span>{children}</span>
    </p>
  )
}

function Legend() {
  return (
    <div className="mt-5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[12.5px] text-[var(--ink-2)]">
      <Swatch colour={gradeColour(5)}>Green street corridor</Swatch>
      <Swatch colour={gradeColour(3)}>Some cover</Swatch>
      <Swatch colour={gradeColour(1)}>Little cover</Swatch>
      <Swatch colour="rgba(62,154,99,0.35)" tall>
        Canopy and parks
      </Swatch>
    </div>
  )
}

function Swatch({ colour, tall, children }: { colour: string; tall?: boolean; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <i
        className={`inline-block w-[22px] shrink-0 rounded ${tall ? 'h-3' : 'h-2.5'}`}
        style={{ background: colour, opacity: tall ? 1 : 0.7 }}
      />
      {children}
    </span>
  )
}
