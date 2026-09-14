// The three headline figures for the chosen suburb. Sources sit behind the info button.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CircleAlert, Search } from 'lucide-react'

import { InfoNote } from '@/components/ui/InfoNote'
import { SectionLabel } from '@/components/ui/SectionLabel'
import { SearchBox } from '@/components/ui/SearchBox'
import { bandColour, DATA_NOTES, HEAT_BANDS } from '@/data/councils'
import { useCountUp } from '@/hooks/useCountUp'
import { useReveal } from '@/hooks/useReveal'
import { trackCardPointer, type StyleWithVars } from '@/library/animation'
import { suggestSuburbs } from '@/library/search/suburbSearch'
import type { HeatBand, Suburb } from '@/types'

interface SuburbSummaryProps {
  suburb: Suburb
  // Shows another suburb, or returns the message to display when nothing matched.
  onSwap: (query: string) => string | null
}

export function SuburbSummary({ suburb, onSwap }: SuburbSummaryProps) {
  const council = suburb.council
  const { ref, state, shown } = useReveal()
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const editRef = useRef<HTMLDivElement>(null)

  // A click anywhere outside the search box turns it back into the button.
  useEffect(() => {
    if (!editing) return
    const onPointerDown = (event: PointerEvent) => {
      if (!editRef.current!.contains(event.target as Node)) setEditing(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [editing])

  const canopy = useCountUp(suburb.canopy, shown)
  const heat = useCountUp(Math.abs(suburb.heat), shown)
  const tall = useCountUp(suburb.tall, shown)

  // Once the button scrolls under the nav it turns fixed, sitting at the nav's
  // height and level. The slot keeps its space so the row does not shift.
  const slotRef = useRef<HTMLDivElement>(null)
  const swapRef = useRef<HTMLButtonElement>(null)
  const [restHeight, setRestHeight] = useState<number>()
  const [pin, setPin] = useState<{ top: number; right: number; height: number; from: number } | null>(null)


  useEffect(() => {
    const slot = slotRef.current!
    setRestHeight(swapRef.current!.offsetHeight)

    const navRect = () => document.querySelector('.navbar')!.getBoundingClientRect()
    const navBottom = Math.round(navRect().bottom)
    const clear = 32

    const measure = () => {
      const nav = navRect()
      return {
        top: nav.top,
        height: nav.height,
        right: document.documentElement.clientWidth - slot.getBoundingClientRect().right,
        from: navBottom - nav.top,
      }
    }

    // Pin the moment the slot slides under the nav. Unpin only once it is fully
    // clear of the nav again, so the two thresholds never fight over one pixel.
    const pinWhen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting && entry.boundingClientRect.top < navBottom) setPin(measure())
      },
      { rootMargin: `-${navBottom}px 0px 0px 0px`, threshold: 1 },
    )
    const unpinWhen = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setPin(null)
      },
      { rootMargin: `-${navBottom + clear}px 0px 0px 0px`, threshold: 1 },
    )
    pinWhen.observe(slot)
    unpinWhen.observe(slot)
    return () => {
      pinWhen.disconnect()
      unpinWhen.disconnect()
    }
  }, [])

  return (
    <section ref={ref} data-s={state} className="relative px-5 pb-16 pt-20 md:px-14 md:pt-24">
      <span
        aria-hidden="true"
        className="breathe pointer-events-none absolute inset-x-0 top-0 -z-0 mx-auto h-[520px] max-w-[1000px]"
        style={{
          background:
            'radial-gradient(closest-side, rgba(62,154,99,.16) 0%, rgba(62,154,99,.06) 45%, transparent 78%)',
        }}
      />

      <div className="relative mx-auto max-w-[1240px]">
        <SectionLabel>Your suburb</SectionLabel>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-6">
          <div>
            <h2 className="text-5xl font-semibold leading-[1.02] tracking-[-0.042em] md:text-[68px]">
              <span className="line">
                <span>{suburb.name}</span>
              </span>
            </h2>
            <p
              className="reveal mt-3 text-[14px] text-[var(--ink-3)]"
              style={{ transitionDelay: '80ms' }}
            >
              {suburb.postcode} · City of {council.name}
            </p>
          </div>

          <div ref={slotRef} className={editing && !pin ? 'w-full sm:w-[440px]' : ''} style={editing && !pin ? undefined : { height: restHeight }}>
            {editing ? (
              // The search box opens where the button was, pinned beside the nav or in the row.
              <div
                ref={editRef}
                className={pin ? 'pin-in swap-pinned fixed z-[900] w-[min(440px,calc(100vw-32px))]' : ''}
                style={pin ? ({ top: pin.top, right: pin.right, '--pin-from': `${pin.from}px` } as StyleWithVars) : undefined}
              >
                <SearchBox
                  placeholder="Another suburb or postcode"
                  action="Show me"
                  invalid={!!error}
                  suggest={suggestSuburbs}
                  onSearch={(query) => setError(onSwap(query))}
                  onChange={() => setError(null)}
                  onCancel={() => setEditing(false)}
                  autoFocus
                />
                {error && (
                  <p
                    role="alert"
                    className="fade-up mt-3 flex items-start gap-2 text-[13.5px] leading-relaxed text-[var(--heat)]"
                  >
                    <CircleAlert size={15} strokeWidth={2} className="mt-[3px] shrink-0" />
                    {error}
                  </p>
                )}
              </div>
            ) : (
              <button
                ref={swapRef}
                type="button"
                onClick={() => setEditing(true)}
                className={`flex items-center gap-2 rounded-full bg-[var(--leaf)] px-5 py-2.5 text-[14px] font-semibold text-[var(--on-leaf)] transition-[height,box-shadow,background-color,opacity,transform] duration-300 hover:bg-[var(--leaf-bright)] ${
                  pin ? 'pin-in swap-pinned fixed z-[900] shadow-[var(--shadow-card)]' : ''
                }`}
                style={
                  (pin
                    ? { top: pin.top, right: pin.right, height: pin.height, '--pin-from': `${pin.from}px` }
                    : { height: restHeight }) as StyleWithVars
                }
              >
                <Search size={14} strokeWidth={1.75} />
                Change Suburb
              </button>
            )}
          </div>
        </div>

        <div className="mt-9 grid gap-4 md:grid-cols-3">
          <StatCard
            i={0}
            label="Tree canopy"
            tag={suburb.canopyLevel === 'suburb' ? 'measured' : 'council'}
            value={`${canopy}%`}
            tone="var(--leaf)"
            foot={
              suburb.canopyLevel === 'suburb'
                ? `of ${suburb.name} is under tree cover`
                : `no suburb figure, showing the City of ${council.name}`
            }
          />
          <StatCard
            i={1}
            label="Heat exposure"
            tag={suburb.canopyLevel === 'suburb' ? 'measured' : 'council'}
            value={`${suburb.heat < 0 ? '−' : suburb.heat > 0 ? '+' : ''}${heat}°`}
            tone={bandColour(suburb.band)}
            foot={<HeatScale band={suburb.band} />}
          />
          <StatCard
            i={2}
            label="Trees over 15 m"
            tag={suburb.canopyLevel === 'suburb' ? 'measured' : 'council'}
            value={`${tall}%`}
            tone="var(--ink)"
            foot="the trees that shade a street"
          />
        </div>

        <div className="reveal mt-5" style={{ transitionDelay: '260ms' }}>
          <InfoNote label="About these figures">
            <p className="max-w-[76ch] text-[15px] leading-relaxed text-[var(--ink-2)]">
              {suburb.summary}
            </p>
            <p className="text-[12.5px] leading-relaxed text-[var(--ink-3)]">{DATA_NOTES.canopy}</p>
            <p className="text-[12.5px] leading-relaxed text-[var(--ink-3)]">{DATA_NOTES.heat}</p>
            <p className="text-[12.5px] leading-relaxed text-[var(--ink-3)]">{DATA_NOTES.tall}</p>
            <p className="text-[12.5px] leading-relaxed text-[var(--ink-3)]">{DATA_NOTES.metro}</p>
          </InfoNote>
        </div>
      </div>
    </section>
  )
}

interface StatCardProps {
  label: string
  value: string
  tone: string
  foot?: ReactNode
  i: number
  tag: 'measured' | 'council'
}

function StatCard({ label, value, tone, foot, i, tag }: StatCardProps) {
  return (
    <div
      className="card rise rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--card)] px-8 py-9"
      style={{ '--i': i } as StyleWithVars}
      onMouseMove={trackCardPointer}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="label">{label}</p>
        <span
          className="rounded-full bg-[var(--leaf-soft)] px-2.5 py-1 text-[10.5px] font-medium uppercase tracking-[.09em] text-[var(--leaf)]"
        >
          {tag}
        </span>
      </div>
      <p
        className="mt-4 text-[56px] font-semibold leading-none tracking-[-0.05em] tabular-nums"
        style={{ color: tone }}
      >
        {value}
      </p>
      {foot && <div className="mt-4 text-[14px] leading-relaxed text-[var(--ink-2)]">{foot}</div>}
    </div>
  )
}

// Four-band legend with the suburb's own band lit up.
function HeatScale({ band }: { band: HeatBand }) {
  return (
    <div>
      <div className="grid grid-cols-4 gap-1">
        {HEAT_BANDS.map((b) => {
          const active = b.band === band
          return (
            <div key={b.band} className="text-center">
              <span
                className="block h-2 rounded-full"
                style={{ background: bandColour(b.band), opacity: active ? 1 : 0.22 }}
              />
              <p
                className="mt-2 text-[11px] leading-tight"
                style={{ color: active ? 'var(--ink)' : 'var(--ink-3)', fontWeight: active ? 500 : 400 }}
              >
                {b.band}
              </p>
            </div>
          )
        })}
      </div>
    </div>
  )
}
