import type { ReactNode } from 'react'
import { ArrowLeft, Check, CircleAlert, Eye, MapPin } from 'lucide-react'

import { CanopyLegend } from '@/components/map/CanopyLegend'
import { gradeLabel } from '@/library/map/mapSetup'
import { RADIUS_M } from '@/library/map/canopyScore'
import { AddressSearch } from '@/pages/explore/AddressSearch'
import type { GeocodeResult, LandUseCover, NeighbourhoodCanopy } from '@/types'

export type CanopyState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'covered'; address: string; score: NeighbourhoodCanopy }
  | { kind: 'outside'; address: string }
  | { kind: 'noAddress'; query: string }
  | { kind: 'down' }

interface CanopyPanelProps {
  state: CanopyState
  searchKey: number
  highlighted: string | null
  onSearch: (place: GeocodeResult | string) => void
  onClear: () => void
  onLandUse: (cover: LandUseCover) => void
}

export function CanopyPanel({ state, searchKey, highlighted, onSearch, onClear, onLandUse }: CanopyPanelProps) {
  return (
    <>
      <div className="shrink-0 border-b border-[var(--line)] px-5 pb-4 pt-5 max-lg:pt-0">
        <p className="label max-lg:hidden">Grey-to-Green</p>
        <h1 className="mt-1.5 text-[19px] font-semibold leading-snug tracking-[-0.02em] max-lg:hidden">
          How much tree cover is around you?
        </h1>
        <div className="mt-4">
          <AddressSearch key={searchKey} busy={state.kind === 'loading'} onSearch={onSearch} />
        </div>

        {state.kind !== 'idle' && state.kind !== 'loading' && (
          <button
            type="button"
            onClick={onClear}
            className="mt-3 flex h-[42px] w-full items-center justify-center gap-2 rounded-full border border-[rgba(217,45,32,.25)] bg-[rgba(217,45,32,.08)] px-5 text-[14px] font-medium text-[#b8322a] transition-[transform,background-color,color,border-color] duration-200 hover:scale-[1.03] hover:border-[var(--heat)] hover:bg-[var(--heat)] hover:text-white active:scale-[0.98]"
          >
            <ArrowLeft size={15} strokeWidth={2} />
            All of Melbourne
          </button>
        )}

        {state.kind === 'noAddress' && (
          <Message>We could not find "{state.query}". Try the street number, street and suburb.</Message>
        )}
        {state.kind === 'down' && <Message>The service is not responding. Try again in a moment.</Message>}
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-5 py-4">
        {state.kind === 'covered' ? (
          <>
            <div className="rounded-[20px] bg-[var(--sunk)] px-4 py-3.5">
              <h2 className="text-[17px] font-semibold leading-tight tracking-[-0.02em]">
                {gradeLabel(state.score.grade)}
              </h2>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-[var(--ink-2)]">
                Trees cover {state.score.canopy}% of the land within {RADIUS_M} m, across {state.score.blocks}{' '}
                city blocks.
              </p>
            </div>
            <Address>{state.address}</Address>
            <p className="label mt-6">Cover by land use nearby</p>
            <p className="mt-1 text-[12px] text-[var(--ink-3)]">Tap a card to highlight those blocks on the map.</p>
            <ul className="mt-3 grid grid-cols-2 gap-2">
              {state.score.landUse.map((cover) => {
                const on = highlighted === cover.cat
                return (
                  <li key={cover.cat}>
                    <button
                      type="button"
                      onClick={() => onLandUse(cover)}
                      aria-pressed={on}
                      className={`flex h-full w-full flex-col gap-2 rounded-2xl border px-3.5 py-3 text-left shadow-[var(--shadow-card)] transition-[transform,border-color,background-color] hover:-translate-y-0.5 hover:border-[var(--leaf-line)] ${
                        on ? 'border-[var(--leaf-line)] bg-[var(--leaf-soft)]' : 'border-[var(--line)] bg-[var(--card)]'
                      }`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate text-[13.5px] font-medium text-[var(--ink)]">{cover.cat}</span>
                        <span
                          className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${
                            on ? 'bg-[var(--leaf)] text-[var(--on-leaf)]' : 'bg-[var(--sunk)] text-[var(--ink-3)]'
                          }`}
                        >
                          {on ? <Check size={13} strokeWidth={2.5} /> : <Eye size={13} strokeWidth={2} />}
                        </span>
                      </span>
                      <span className="font-tech text-[20px] leading-none text-[var(--ink)]">{cover.canopy}%</span>
                      <span className="text-[11.5px] text-[var(--ink-3)]">{on ? 'Shown on map' : 'Show on map'}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <CanopyLegend className="mt-5" />
          </>
        ) : state.kind === 'outside' ? (
          <>
            <div className="rounded-2xl bg-[rgba(242,183,5,.12)] px-4 py-3 text-[13px] leading-relaxed text-[var(--warn-ink)]">
              No canopy data within {RADIUS_M} m of this address.
            </div>
            <Address>{state.address}</Address>
          </>
        ) : (
          <>
            <p className="text-[14px] leading-relaxed text-[var(--ink-2)]">
              Greater Melbourne shaded by how much of each block sits under trees, from red for almost
              none to green for a third or more. Buildings and roads stay grey.
            </p>
            <CanopyLegend className="mt-5" />
            <p className="mt-5 text-[11.5px] leading-relaxed text-[var(--ink-3)]">
              Tree canopy: Victorian DTP Urban Vegetation 2018, on ABS 2016 mesh blocks. CC BY 4.0.
            </p>
          </>
        )}
      </div>
    </>
  )
}

function Address({ children }: { children: ReactNode }) {
  return (
    <p className="mt-3 flex items-start gap-1.5 text-[12.5px] leading-relaxed text-[var(--ink-3)]">
      <MapPin size={13} strokeWidth={2} className="mt-[3px] shrink-0" />
      <span>{children}</span>
    </p>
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
