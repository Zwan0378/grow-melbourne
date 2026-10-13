import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { CircleAlert, Search } from 'lucide-react'

import { DataLink } from '@/components/ui/DataLink'
import { InfoNote } from '@/components/ui/InfoNote'
import { Ref } from '@/components/ui/Ref'
import { SectionLabel } from '@/components/ui/SectionLabel'
import { SearchBox } from '@/components/ui/SearchBox'
import { bandColour, HEAT_BANDS } from '@/data/councils'
import { coolerThan } from '@/data/notes'
import { useCountUp } from '@/hooks/useCountUp'
import { useReveal } from '@/hooks/useReveal'
import { trackCardPointer, type StyleWithVars } from '@/library/animation'
import { suburbKey, suggestSuburbs } from '@/library/search/suburbSearch'
import type { CanopyLevel, HeatBand, Suburb } from '@/types'

interface SuburbSummaryProps {
  suburb: Suburb
  onSwap: (query: string) => string | null
}

export function SuburbSummary({ suburb, onSwap }: SuburbSummaryProps) {
  const council = suburb.council
  const { ref, state, shown } = useReveal()
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const editRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!editing) return
    const onPointerDown = (event: PointerEvent) => {
      if (!editRef.current!.contains(event.target as Node)) setEditing(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [editing])

  const canopy = useCountUp(suburb.canopy, shown)
  const tall = useCountUp(suburb.tall, shown)

  const slotRef = useRef<HTMLDivElement>(null)
  const swapRef = useRef<HTMLButtonElement>(null)
  const [restHeight, setRestHeight] = useState<number>()
  const [pin, setPin] = useState<{ top: number; right: number; height: number; narrow: boolean } | null>(null)

  useEffect(() => {
    const slot = slotRef.current!
    setRestHeight(swapRef.current!.offsetHeight)

    const navRect = () => document.querySelector('.navbar')!.getBoundingClientRect()
    const navTop = Math.round(navRect().top)
    const clear = 8

    // the pinned button keeps the slot's right edge; on a phone the slot sits left, so the button goes to the navbar's own margin instead
    const measure = () => {
      const nav = navRect()
      const narrow = window.innerWidth < 640
      return {
        top: nav.top,
        height: nav.height,
        right: narrow ? 16 : document.documentElement.getBoundingClientRect().right - slot.getBoundingClientRect().right,
        narrow,
      }
    }

    const update = () => {
      const top = slot.getBoundingClientRect().top
      setPin((current) => {
        if (!current && top <= navTop + 1) return measure()
        if (current && top > navTop + clear) return null
        return current
      })
    }
    const onScroll = () => requestAnimationFrame(update)
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // on a phone the open search box drops under the navbar, where there is room for it
  const control = editing ? (
    <div
      ref={editRef}
      className={pin ? 'swap-pinned fixed z-[900] w-[min(440px,calc(100vw-32px))]' : ''}
      style={pin ? { top: pin.narrow ? pin.top + pin.height + 8 : pin.top, right: pin.right } : undefined}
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
      onClick={() => {
        setError(null)
        setEditing(true)
      }}
      className={`flex items-center gap-2 rounded-full bg-[var(--leaf)] px-5 py-2.5 text-[14px] font-semibold text-[var(--on-leaf)] transition-[height,box-shadow,background-color,opacity,transform] duration-300 hover:bg-[var(--leaf-bright)] ${
        pin ? 'swap-pinned fixed z-[900] shadow-[var(--shadow-card)]' : ''
      }`}
      style={pin ? ({ top: pin.top, right: pin.right, height: pin.height, '--swap-size': `${pin.height}px` } as CSSProperties) : { height: restHeight }}
    >
      <Search size={14} strokeWidth={1.75} />
      <span className="swap-label">Change Suburb</span>
    </button>
  )

  return (
    <section data-home-section="summary" ref={ref} data-s={state} className="relative px-5 pb-16 pt-20 md:px-14 md:pt-24">
      <span
        data-home-fade
        aria-hidden="true"
        className="breathe pointer-events-none absolute inset-x-0 top-0 -z-0 mx-auto h-[520px] max-w-[1000px]"
        style={{
          background:
            'radial-gradient(closest-side, rgba(62,154,99,.16) 0%, rgba(62,154,99,.06) 45%, transparent 78%)',
        }}
      />

      <div className="relative mx-auto max-w-[1240px]">
        <div data-home-fade>
          <SectionLabel>Your suburb</SectionLabel>
        </div>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-6">
          <div data-home-fade>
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

          <div data-home-slot ref={slotRef} className={editing && !pin ? 'w-full sm:w-[440px]' : ''} style={editing && !pin ? undefined : { height: restHeight }}>
            {pin ? createPortal(control, document.body) : control}
          </div>
        </div>

        <div data-home-cards="summary" className="mt-9 grid gap-4 md:grid-cols-3">
          <div className="grid">
            <StatCard
              i={0}
              label="Tree canopy"
              level={suburb.canopyLevel}
              value={`${canopy}%`}
              mark={<Ref n={1} suburb={suburb} />}
              tone="var(--leaf)"
              foot={
                suburb.canopyLevel === 'suburb'
                  ? `of ${suburb.name} was under tree cover in 2018`
                  : `No separate 2018 figure for ${suburb.name}. This is the City of ${council.name}.`
              }
            />
          </div>
          <div className="grid">
            <StatCard
              i={1}
              label="Heat exposure"
              level={suburb.canopyLevel}
              value={suburb.band}
              mark={<Ref n={2} suburb={suburb} />}
              tone={bandColour(suburb.band)}
              foot={
                <>
                  <HeatScale band={suburb.band} />
                  <p className="mt-3">
                    {suburb.canopyLevel === 'suburb' ? suburb.name : `The City of ${council.name}`} was cooler than{' '}
                    {coolerThan(suburb)}% of Melbourne suburbs in 2018
                  </p>
                </>
              }
            />
          </div>
          <div className="grid">
            <StatCard
              i={2}
              label="Trees over 15 metres"
              level={suburb.canopyLevel}
              value={`${tall}%`}
              mark={<Ref n={3} suburb={suburb} />}
              tone="var(--ink)"
              foot="was under trees taller than 15 metres in 2018"
            />
          </div>
        </div>

        <div data-home-fade className="reveal mt-5" style={{ transitionDelay: '260ms' }}>
          <InfoNote label="About these figures">
            <p className="max-w-[76ch] text-[15px] leading-relaxed text-[var(--ink-2)]">
              {suburb.summary}
            </p>
            <p className="text-[13px] leading-relaxed text-[var(--ink-3)]">
              Every figure on this page carries a small number. Tap it for where the figure comes from and how it is
              worked out, or read the{' '}
              <DataLink href={`#/data/${suburbKey(suburb.name)}`} className="text-[var(--leaf)] underline underline-offset-2">
                data and methods
              </DataLink>{' '}
              page.
            </p>
          </InfoNote>
        </div>
      </div>
    </section>
  )
}

interface StatCardProps {
  label: string
  value: string
  mark: ReactNode
  tone: string
  foot: ReactNode
  i: number
  level: CanopyLevel
}

function StatCard({ label, value, mark, tone, foot, i, level }: StatCardProps) {
  return (
    <div
      className="card rise rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--card)] px-8 py-9"
      style={{ '--i': i } as StyleWithVars}
      onMouseMove={trackCardPointer}
    >
      <div className="flex items-center justify-between gap-3">
        <p className="label">{label}</p>
        <span
          className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[10.5px] font-medium uppercase tracking-[.09em] ${
            level === 'suburb' ? 'bg-[var(--leaf-soft)] text-[var(--leaf)]' : 'bg-[var(--warn-soft)] text-[var(--warn-ink)]'
          }`}
        >
          {level} figure
        </span>
      </div>
      <p
        className="mt-4 text-[clamp(38px,4.5vw,56px)] font-semibold leading-none tracking-[-0.05em] tabular-nums"
        style={{ color: tone }}
      >
        {value}
        {mark}
      </p>
      <div className="mt-4 text-[14px] leading-relaxed text-[var(--ink-2)]">{foot}</div>
    </div>
  )
}

// the four quarters of the 2018 heat ranking, coolest first
function HeatScale({ band }: { band: HeatBand }) {
  return (
    <div className="grid grid-cols-4 gap-1">
      {HEAT_BANDS.map((b) => {
        const active = b === band
        return (
          <div key={b} className="text-center">
            <span className="block h-2 rounded-full" style={{ background: bandColour(b), opacity: active ? 1 : 0.22 }} />
            <p
              className="mt-2 text-[11px] leading-tight"
              style={{ color: active ? 'var(--ink)' : 'var(--ink-3)', fontWeight: active ? 500 : 400 }}
            >
              {b}
            </p>
          </div>
        )
      })}
    </div>
  )
}
