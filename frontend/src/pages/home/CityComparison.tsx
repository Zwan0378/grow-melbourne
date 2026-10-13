import type { ReactNode } from 'react'

import { Ref } from '@/components/ui/Ref'
import { SectionLabel } from '@/components/ui/SectionLabel'
import { METRO } from '@/data/councils'
import { MEASURED_COUNT } from '@/data/suburbs'
import { useReveal } from '@/hooks/useReveal'
import { trackCardPointer, type StyleWithVars } from '@/library/animation'
import type { Suburb } from '@/types'

export function CityComparison({ suburb }: { suburb: Suburb }) {
  const council = suburb.council
  const { ref, state } = useReveal()
  const canopyGap = suburb.canopy - METRO.canopy
  const below = canopyGap < 0
  const canopyMax = Math.max(32, suburb.canopy)
  const tallMax = Math.max(16, suburb.tall)
  // the suburb bar carries the council figure when the mapping has none for the suburb itself
  const shown = suburb.canopyLevel === 'suburb' ? suburb.name : `${suburb.name} (council figure)`

  return (
    <section data-home-section="comparison" ref={ref} data-s={state} className="relative px-5 py-16 md:px-14 md:py-20">
      <div className="mx-auto max-w-[1240px]">
        <SectionLabel>Against the city</SectionLabel>
        <h2 className="mt-4 max-w-[22ch] text-4xl font-semibold leading-[1.06] tracking-[-0.04em] md:text-[52px]">
          <span className="line">
            <span>How {suburb.name} sits</span>
          </span>
          <span className="line">
            <span>
              against <span className="hl">Melbourne</span>.
            </span>
          </span>
        </h2>

        <div data-home-cards="comparison" className="mt-9 grid gap-4 lg:grid-cols-[1.35fr_0.65fr]">
          <div className="reveal relative">
            <div
              className="card h-full rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--card)] px-8 py-9 md:px-10"
              onMouseMove={trackCardPointer}
            >
              <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
                <p className="label">Tree canopy, per cent of area, 2018</p>
                <BarLegend />
              </div>
              <div className="mt-4">
                <Bar
                  name={shown}
                  value={suburb.canopy}
                  colour={gapColour(suburb.canopy, METRO.canopy)}
                  i={0}
                  max={canopyMax}
                />
                <Bar
                  name={`City of ${council.name}`}
                  value={council.canopy}
                  colour={gapColour(council.canopy, METRO.canopy)}
                  i={1}
                  max={canopyMax}
                />
                <Bar
                  name={
                    <span className="whitespace-nowrap">
                      Melbourne average
                      <Ref n={4} suburb={suburb} />
                    </span>
                  }
                  value={METRO.canopy}
                  colour="var(--neutral)"
                  i={2}
                  max={canopyMax}
                />
              </div>

              <div className="mt-7 border-t border-[var(--line)] pt-6">
                <p className="label">Trees over 15 metres, per cent of area, 2018</p>
                <div className="mt-3">
                  <Bar
                    name={shown}
                    value={suburb.tall}
                    colour={gapColour(suburb.tall, METRO.tall)}
                    i={3}
                    max={tallMax}
                  />
                  <Bar
                    name={`City of ${council.name}`}
                    value={council.tall}
                    colour={gapColour(council.tall, METRO.tall)}
                    i={4}
                    max={tallMax}
                  />
                  <Bar
                    name="Melbourne average"
                    value={METRO.tall}
                    colour="var(--neutral)"
                    i={5}
                    max={tallMax}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="reveal relative">
            <div
              className="card flex h-full flex-col justify-center rounded-[var(--r-lg)] border px-8 py-10 text-center"
              style={{
                borderColor: below ? 'rgba(217,45,32,.28)' : 'rgba(42,112,71,.28)',
                background: below ? 'rgba(217,45,32,.06)' : 'rgba(42,112,71,.06)',
              }}
              onMouseMove={trackCardPointer}
            >
              <p className="label">Difference in canopy</p>
              <p
                className="mt-4 text-[68px] font-semibold leading-none tracking-[-0.05em] tabular-nums"
                style={{ color: below ? 'var(--heat)' : 'var(--leaf)' }}
              >
                {canopyGap < 0 ? '−' : canopyGap > 0 ? '+' : ''}
                {Math.abs(canopyGap).toFixed(1)}
              </p>
              <p className="mt-4 text-[14.5px] leading-relaxed text-[var(--ink-2)]">
                percentage points {below ? 'below' : 'above'} the Melbourne{' '}
                <span className="whitespace-nowrap">
                  average
                  <Ref n={4} suburb={suburb} />
                </span>
              </p>
              <GapBar name={shown} value={suburb.canopy} metro={METRO.canopy} max={canopyMax} below={below} />
              <p className="mt-6 text-[13px] text-[var(--ink-3)]">
                {suburb.canopyLevel === 'suburb' ? (
                  <>
                    Rank {suburb.rank} of {MEASURED_COUNT} suburbs for canopy, 1 ={' '}
                    <span className="whitespace-nowrap">
                      most
                      <Ref n={5} suburb={suburb} />
                    </span>
                  </>
                ) : (
                  `Not ranked: this is the City of ${council.name} figure`
                )}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

// every bar is judged the same way, so the legend holds for the council too
function gapColour(value: number, metro: number) {
  return value < metro ? 'var(--heat)' : 'var(--leaf-bright)'
}

function BarLegend() {
  return (
    <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[var(--ink-3)]">
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: 'var(--heat)' }} />
        below Melbourne average
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: 'var(--leaf-bright)' }} />
        above
      </span>
    </p>
  )
}

function GapBar({ name, value, metro, max, below }: {
  name: string
  value: number
  metro: number
  max: number
  below: boolean
}) {
  const pct = (v: number) => `${(v / max) * 100}%`
  const lo = Math.min(value, metro)
  const hi = Math.max(value, metro)
  const colour = below ? 'var(--heat)' : 'var(--leaf)'
  const dot = 'absolute top-1/2 h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-[var(--card)]'
  return (
    <div className="mt-7">
      <div className="relative h-[10px] w-full rounded-full bg-[var(--sunk)]">
        <span
          className="absolute inset-y-0 rounded-full"
          style={{ left: pct(lo), width: pct(hi - lo), background: colour, opacity: 0.35 }}
        />
        <span className={dot} style={{ left: pct(metro), background: 'var(--neutral)' }} />
        <span className={dot} style={{ left: pct(value), background: colour }} />
      </div>
      <div className="mt-4 flex justify-center gap-5 text-[12.5px] text-[var(--ink-3)]">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: colour }} />
          {name} {value}%
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: 'var(--neutral)' }} />
          Melbourne {metro}%
        </span>
      </div>
    </div>
  )
}

interface BarProps {
  name: ReactNode
  value: number
  colour: string
  i: number
  max: number
}

function Bar({ name, value, colour, i, max }: BarProps) {
  return (
    <div className="grid grid-cols-[1fr_52px] items-center gap-x-4 gap-y-1.5 py-3 sm:grid-cols-[minmax(96px,160px)_1fr_58px] sm:gap-y-0">
      <span className="text-[14.5px] text-[var(--ink-2)]">{name}</span>
      <span className="text-right text-[14.5px] font-medium tabular-nums text-[var(--ink)] sm:order-last">
        {value}%
      </span>
      <span className="col-span-2 block h-[14px] w-full rounded-full bg-[var(--sunk)] sm:col-span-1">
        <span
          className="barfill"
          style={{ width: `${(value / max) * 100}%`, background: colour, '--i': i } as StyleWithVars}
        />
      </span>
    </div>
  )
}
