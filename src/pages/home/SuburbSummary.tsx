// The three headline figures for the chosen suburb, with sources behind an info toggle.
// 所选郊区的三个核心数据，来源收在信息按钮里。
import { Search } from 'lucide-react'

import { InfoNote } from '@/components/ui/InfoNote'
import { SectionLabel } from '@/components/ui/SectionLabel'
import { bandColour, DATA_NOTES } from '@/data/councils'
import { SUBURBS } from '@/data/suburbs'
import { useCountUp } from '@/hooks/useCountUp'
import { useReveal } from '@/hooks/useReveal'
import { trackCardPointer, type StyleWithVars } from '@/utilities/motion'
import type { Suburb } from '@/types'

export function SuburbSummary({ suburb, onSwap }: { suburb: Suburb; onSwap: () => void }) {
  const council = suburb.council
  const siblings = SUBURBS.filter((s) => s.postcode === suburb.postcode && s.name !== suburb.name)
  const { ref, state, shown } = useReveal()

  const canopy = useCountUp(suburb.canopy, shown)
  const heat = useCountUp(Math.abs(suburb.heat), shown)
  const tall = useCountUp(suburb.tall, shown)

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
              {suburb.postcode} · City of {council.name} · {council.region} region
              {council.formerName ? ` · named ${council.formerName} in the 2018 report` : ''}
            </p>
            {siblings.length > 0 && (
              <p
                className="reveal mt-1.5 text-[13px] text-[var(--ink-3)]"
                style={{ transitionDelay: '110ms' }}
              >
                {suburb.postcode} also covers {siblings.map((s) => s.name).join(', ')}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onSwap}
            className="reveal flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--card)] px-5 py-2.5 text-[14px] text-[var(--ink-2)] transition-colors hover:border-[var(--leaf-line)] hover:text-[var(--leaf)]"
            style={{ transitionDelay: '120ms' }}
          >
            <Search size={14} strokeWidth={1.75} />
            Change suburb
          </button>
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
                ? `of ${suburb.name} sits under tree cover, 2018 capture`
                : `no separate figure for ${suburb.name}, showing the City of ${council.name}`
            }
          />
          <StatCard
            i={1}
            label="Heat exposure"
            tag={suburb.canopyLevel === 'suburb' ? 'measured' : 'council'}
            value={`${suburb.heat > 0 ? '+' : '−'}${heat}°`}
            tone={bandColour(suburb.band)}
            foot={`${suburb.band.toLowerCase()} against the median Melbourne suburb`}
          />
          <StatCard
            i={2}
            label="Tall tree cover"
            tag={suburb.canopyLevel === 'suburb' ? 'measured' : 'council'}
            value={`${tall}%`}
            tone="var(--ink)"
            foot="sits under trees over 15 metres, the ones that shade a street"
          />
        </div>

        <div
          className="card reveal mt-4 rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--card)] p-8 md:p-10"
          style={{ transitionDelay: '260ms' }}
          onMouseMove={trackCardPointer}
        >
          <p className="max-w-[76ch] text-[17px] leading-relaxed text-[var(--ink-2)]">
            {suburb.summary}
          </p>
          <div className="mt-5">
            <InfoNote label="Where these figures come from">
              <p className="text-[12.5px] leading-relaxed text-[var(--ink-3)]">
                {DATA_NOTES.canopy}
              </p>
              <p className="text-[12.5px] leading-relaxed text-[var(--ink-3)]">{DATA_NOTES.heat}</p>
              <p className="text-[12.5px] leading-relaxed text-[var(--ink-3)]">{DATA_NOTES.tall}</p>
              <p className="text-[12.5px] leading-relaxed text-[var(--ink-3)]">{DATA_NOTES.metro}</p>
            </InfoNote>
          </div>
        </div>
      </div>
    </section>
  )
}

interface StatCardProps {
  label: string
  value: string
  tone: string
  foot: string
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
      <p className="mt-4 text-[14px] leading-relaxed text-[var(--ink-2)]">{foot}</p>
    </div>
  )
}
