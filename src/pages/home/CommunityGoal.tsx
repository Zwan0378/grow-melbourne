import { useLayoutEffect, useRef } from 'react'

import { CanopyPlan } from '@/components/canvas/CanopyPlan'
import { SectionLabel } from '@/components/ui/SectionLabel'
import { DATA_NOTES } from '@/data/councils'
import { useReveal } from '@/hooks/useReveal'
import { prefersReducedMotion, trackCardPointer, type StyleWithVars } from '@/utilities/motion'
import { gsap } from '@/utilities/scroll'
import type { Suburb } from '@/types'

const RADIUS = 118
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

function tickAt(share: number) {
  const angle = (share * 360 - 90) * (Math.PI / 180)
  return {
    x1: 150 + Math.cos(angle) * (RADIUS - 15),
    y1: 150 + Math.sin(angle) * (RADIUS - 15),
    x2: 150 + Math.cos(angle) * (RADIUS + 15),
    y2: 150 + Math.sin(angle) * (RADIUS + 15),
    lx: 150 + Math.cos(angle) * (RADIUS + 30),
    ly: 150 + Math.sin(angle) * (RADIUS + 30) + 4,
    anchor: (Math.cos(angle) < -0.2 ? 'end' : Math.cos(angle) > 0.2 ? 'start' : 'middle') as 'end' | 'start' | 'middle',
  }
}

export function CommunityGoal({ suburb }: { suburb: Suburb }) {
  const council = suburb.council
  const { ref, state } = useReveal()
  const coverage = useRef(0)
  const arcRef = useRef<SVGCircleElement>(null)
  const valueRef = useRef<SVGTextElement>(null)
  const barRef = useRef<HTMLSpanElement>(null)

  const todayShare = Math.min(1, suburb.canopy / suburb.goal)
  const projectedShare = Math.min(1, suburb.projected / suburb.goal)
  const todayTick = tickAt(todayShare)
  const projectedTick = tickAt(projectedShare)

  useLayoutEffect(() => {
    const paint = (p: number) => {
      coverage.current = p
      if (arcRef.current) {
        arcRef.current.style.strokeDashoffset = `${CIRCUMFERENCE * (1 - p)}`
      }
      if (valueRef.current) {
        valueRef.current.textContent = `${(p * suburb.goal).toFixed(1)}%`
      }
      if (barRef.current) {
        barRef.current.style.width = `${p * 100}%`
      }
    }

    if (prefersReducedMotion()) {
      paint(1)
      return
    }

    paint(0)
    const context = gsap.context(() => {
      const state_ = { p: 0 }
      const media = gsap.matchMedia()

      media.add('(min-width: 768px) and (min-height: 700px)', () => {
        gsap.to(state_, {
          p: 1,
          ease: 'none',
          onUpdate: () => paint(state_.p),
          scrollTrigger: {
            trigger: ref.current,
            start: 'top top',
            end: '+=1500',
            pin: true,
            scrub: 0.7,
            anticipatePin: 1,
          },
        })
      })

      media.add('(max-width: 767px), (max-height: 699px)', () => {
        gsap.to(state_, {
          p: 1,
          ease: 'none',
          onUpdate: () => paint(state_.p),
          scrollTrigger: {
            trigger: ref.current,
            start: 'top 88%',
            end: 'bottom 65%',
            scrub: 0.7,
          },
        })
      })
    }, ref)

    return () => context.revert()
  }, [ref, suburb.goal])

  return (
    <section ref={ref} data-s={state} className="relative px-5 py-16 md:px-14 md:py-20">
      <div className="mx-auto max-w-[1240px]">
        <div
          className="card reveal relative overflow-hidden rounded-[var(--r-lg)] border border-[rgba(42,112,71,.2)] bg-[rgba(42,112,71,.05)] px-7 py-12 md:px-14 md:py-16"
          onMouseMove={trackCardPointer}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.5]"
            style={{
              maskImage:
                'radial-gradient(120% 100% at 50% 40%, black 30%, rgba(0,0,0,0.35) 66%, transparent 88%)',
              WebkitMaskImage:
                'radial-gradient(120% 100% at 50% 40%, black 30%, rgba(0,0,0,0.35) 66%, transparent 88%)',
            }}
          >
            <CanopyPlan progress={coverage} scan origin="radial" seed={9721} className="h-full w-full" />
          </div>

          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 hidden lg:block"
            style={{
              background:
                'linear-gradient(100deg, rgba(247,244,237,0) 30%, rgba(247,244,237,0.5) 48%, rgba(247,244,237,0.86) 62%)',
            }}
          />

          <span
            aria-hidden="true"
            className="breathe pointer-events-none absolute -right-40 -top-40 h-[620px] w-[620px] rounded-full"
            style={{
              background:
                'radial-gradient(closest-side, rgba(62,154,99,.22) 0%, rgba(62,154,99,.08) 46%, transparent 78%)',
            }}
          />

          <div className="relative grid items-center gap-12 lg:grid-cols-[0.95fr_1.05fr]">
            <div className="mx-auto">
              <svg
                width="340"
                height="286"
                viewBox="-40 -10 380 320"
                role="img"
                aria-label={`${suburb.name} is at ${suburb.canopy} per cent canopy against a community goal of ${suburb.goal} per cent`}
              >
                <circle
                  cx="150"
                  cy="150"
                  r={RADIUS}
                  fill="none"
                  stroke="rgba(38,52,40,.08)"
                  strokeWidth="20"
                />
                <circle
                  ref={arcRef}
                  cx="150"
                  cy="150"
                  r={RADIUS}
                  fill="none"
                  stroke="var(--leaf)"
                  strokeWidth="20"
                  strokeLinecap="round"
                  strokeDasharray={CIRCUMFERENCE}
                  strokeDashoffset={CIRCUMFERENCE}
                  transform="rotate(-90 150 150)"
                />
                <line
                  x1={todayTick.x1}
                  y1={todayTick.y1}
                  x2={todayTick.x2}
                  y2={todayTick.y2}
                  stroke="var(--ink)"
                  strokeWidth="2"
                />
                <text
                  x={todayTick.lx}
                  y={todayTick.ly}
                  textAnchor={todayTick.anchor}
                  fill="var(--ink-3)"
                  style={{ font: '500 11px "JetBrains Mono", monospace', letterSpacing: '0.06em' }}
                >
                  today
                </text>
                <line
                  x1={projectedTick.x1}
                  y1={projectedTick.y1}
                  x2={projectedTick.x2}
                  y2={projectedTick.y2}
                  stroke="rgba(42,112,71,.55)"
                  strokeWidth="2"
                />
                <text
                  x={projectedTick.lx}
                  y={projectedTick.ly}
                  textAnchor={projectedTick.anchor}
                  fill="var(--ink-3)"
                  style={{ font: '500 11px "JetBrains Mono", monospace', letterSpacing: '0.06em' }}
                >
                  approved
                </text>
                <text
                  ref={valueRef}
                  x="150"
                  y="144"
                  textAnchor="middle"
                  fill="var(--ink)"
                  style={{ font: '600 54px Inter, sans-serif', letterSpacing: '-2.5px' }}
                >
                  0.0%
                </text>
                <text
                  x="150"
                  y="174"
                  textAnchor="middle"
                  fill="var(--ink-3)"
                  style={{ font: '400 13px Inter, sans-serif' }}
                >
                  canopy, goal {suburb.goal}%
                </text>
              </svg>
            </div>

            <div>
              <SectionLabel>The community goal</SectionLabel>
              <h2 className="mt-4 max-w-[18ch] text-4xl font-semibold leading-[1.06] tracking-[-0.04em] md:text-[48px]">
                <span className="line">
                  <span>The community</span>
                </span>
                <span className="line">
                  <span>
                    canopy <span className="hl">goal</span>.
                  </span>
                </span>
              </h2>
              <p className="reveal mt-5 max-w-[48ch] text-[16px] leading-relaxed text-[var(--ink-2)]">
                A {suburb.goal} per cent canopy target would mean lifting {suburb.name} by{' '}
                {(suburb.goal - suburb.canopy).toFixed(1)} points from where it sits today. Approved
                planting in the pipeline moves it part of the way, and community requests decide
                where the rest goes.
              </p>

              <dl className="mt-8 grid gap-x-10 gap-y-6 sm:grid-cols-3">
                <GoalStat
                  i={0}
                  term="If approved work is completed"
                  value={`${suburb.projected}%`}
                  tone="var(--leaf)"
                  meta={`up ${(suburb.projected - suburb.canopy).toFixed(1)} points`}
                />
                <GoalStat
                  i={1}
                  term="Projects approved"
                  value={`${council.approvedProjects}`}
                  tone="var(--ink)"
                  meta="not yet in the ground"
                />
                <GoalStat
                  i={2}
                  term="Trees funded"
                  value={`${council.treesApproved}`}
                  tone="var(--ink)"
                  meta="across those projects"
                />
              </dl>

              <div className="mt-9">
                <div className="relative h-[14px] w-full overflow-hidden rounded-full bg-[var(--sunk)]">
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 rounded-full"
                    style={{ width: `${projectedShare * 100}%`, background: 'rgba(62,154,99,.28)' }}
                  />
                  <span
                    ref={barRef}
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 rounded-full"
                    style={{ width: '0%', background: 'var(--leaf)' }}
                  />
                </div>
                <div className="mt-2.5 flex justify-between text-[12px] text-[var(--ink-3)]">
                  <span>0%</span>
                  <span>goal {suburb.goal}%</span>
                </div>
              </div>

              <p className="mt-6 text-[12.5px] leading-relaxed text-[var(--ink-3)]">
                {DATA_NOTES.goal}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

interface GoalStatProps {
  term: string
  value: string
  meta: string
  tone: string
  i: number
}

function GoalStat({ term, value, meta, tone, i }: GoalStatProps) {
  return (
    <div className="rise" style={{ '--i': i } as StyleWithVars}>
      <dt className="text-[12.5px] leading-snug text-[var(--ink-3)]">{term}</dt>
      <dd
        className="mt-2 text-[32px] font-semibold leading-none tracking-[-0.04em] tabular-nums"
        style={{ color: tone }}
      >
        {value}
      </dd>
      <p className="mt-1.5 text-[12px] text-[var(--ink-3)]">{meta}</p>
    </div>
  )
}
