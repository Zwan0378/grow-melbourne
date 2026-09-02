// Scroll-driven canopy goal. GSAP pins the section and scroll progress drives the ring, the counter and the street plan.
// 随滚动推进的树冠目标。GSAP 钉住该区块，滚动进度驱动圆环、计数和街道图。
import { useLayoutEffect, useRef } from 'react'
import { Check } from 'lucide-react'

import { CanopyPlan } from '@/components/canvas/CanopyPlan'
import { InfoNote } from '@/components/ui/InfoNote'
import { SectionLabel } from '@/components/ui/SectionLabel'
import { DATA_NOTES } from '@/data/councils'
import { useReveal } from '@/hooks/useReveal'
import { prefersReducedMotion, trackCardPointer } from '@/utilities/motion'
import { gsap } from '@/utilities/gsap'
import type { Suburb } from '@/types'

const RADIUS = 118
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

interface Milestone {
  at: number
  title: string
  meta: string
}

export function CommunityGoal({ suburb }: { suburb: Suburb }) {
  const council = suburb.council
  const { ref, state } = useReveal()
  const coverage = useRef(0)

  const arcRef = useRef<SVGCircleElement>(null)
  const valueRef = useRef<SVGTextElement>(null)
  const gainRef = useRef<SVGTextElement>(null)
  const plantedRef = useRef<HTMLSpanElement>(null)
  const remainingRef = useRef<HTMLParagraphElement>(null)
  const pulseRef = useRef<HTMLSpanElement>(null)
  const barRef = useRef<HTMLSpanElement>(null)
  const stepRefs = useRef<(HTMLLIElement | null)[]>([])
  const plantedCount = useRef(-1)

  const treesNeeded = suburb.treesNeeded
  const perYear = suburb.perYear
  const todayShare = Math.min(1, suburb.canopy / suburb.goal)

  const years = [1, 5, 10]
  const steps: Milestone[] = [
    ...years.map((year) => ({
      at: Math.min(0.92, (perYear * year) / treesNeeded),
      title: year === 1 ? 'One year of planting at that pace' : `${year} years of planting`,
      meta: `${(perYear * year).toLocaleString()} trees`,
    })),
    {
      at: 1,
      title: `${suburb.name} reaches ${suburb.goal}% in ${council.goalYear}`,
      meta: `${treesNeeded.toLocaleString()} trees`,
    },
  ]

  useLayoutEffect(() => {
    const paint = (p: number) => {
      coverage.current = p

      const canopy = suburb.canopy + (suburb.goal - suburb.canopy) * p
      const share = todayShare + (1 - todayShare) * p
      const planted = Math.round(treesNeeded * p)

      if (arcRef.current) arcRef.current.style.strokeDashoffset = `${CIRCUMFERENCE * (1 - share)}`
      if (valueRef.current) valueRef.current.textContent = `${canopy.toFixed(1)}%`
      if (gainRef.current) {
        gainRef.current.textContent = p > 0.004 ? `+${(canopy - suburb.canopy).toFixed(1)} points` : 'today'
      }
      if (barRef.current) barRef.current.style.width = `${share * 100}%`

      if (planted !== plantedCount.current) {
        plantedCount.current = planted
        if (plantedRef.current) plantedRef.current.textContent = `${planted}`
        if (remainingRef.current) {
          remainingRef.current.textContent =
            planted >= treesNeeded
              ? 'The gap is closed. Now the real part.'
              : `${treesNeeded - planted} more to close the gap`
        }
        if (pulseRef.current) {
          pulseRef.current.style.transition = 'none'
          pulseRef.current.style.opacity = '1'
          requestAnimationFrame(() => {
            if (!pulseRef.current) return
            pulseRef.current.style.transition = 'opacity 0.55s var(--ease-out)'
            pulseRef.current.style.opacity = '0'
          })
        }
      }

      steps.forEach((step, index) => {
        const node = stepRefs.current[index]
        if (node) node.dataset.on = p >= step.at ? 'true' : 'false'
      })
    }

    if (prefersReducedMotion()) {
      paint(1)
      return
    }

    paint(0)
    const context = gsap.context(() => {
      const scrolled = { p: 0 }
      const media = gsap.matchMedia()

      media.add('(min-width: 768px) and (min-height: 700px)', () => {
        const timeline = gsap.timeline({
          scrollTrigger: {
            trigger: ref.current,
            start: 'top 36px',
            end: '+=2500',
            pin: true,
            scrub: 0.6,
            anticipatePin: 1,
          },
        })
        timeline.to(scrolled, { p: 1, ease: 'none', duration: 0.78, onUpdate: () => paint(scrolled.p) })
        timeline.to({}, { duration: 0.22 })
      })

      media.add('(max-width: 767px), (max-height: 699px)', () => {
        gsap.to(scrolled, {
          p: 1,
          ease: 'none',
          onUpdate: () => paint(scrolled.p),
          scrollTrigger: {
            trigger: ref.current,
            start: 'top 88%',
            end: 'bottom 65%',
            scrub: 0.6,
          },
        })
      })
    }, ref)

    return () => context.revert()
  }, [ref, suburb.canopy, suburb.goal, suburb.name, todayShare, treesNeeded])

  return (
    <section ref={ref} data-s={state} className="relative px-5 py-16 md:px-14 md:py-20">
      <div className="mx-auto max-w-[1240px]">
        <div
          className="card reveal relative overflow-hidden rounded-[var(--r-lg)] border border-[rgba(42,112,71,.2)] bg-[rgba(42,112,71,.05)] px-6 py-9 md:px-12 md:py-10"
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
            <CanopyPlan progress={coverage} seed={9721} className="h-full w-full" />
          </div>

          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 hidden lg:block"
            style={{
              background:
                'linear-gradient(100deg, rgba(247,244,237,0) 30%, rgba(247,244,237,0.5) 48%, rgba(247,244,237,0.86) 62%)',
            }}
          />

          <div className="relative grid items-center gap-8 lg:grid-cols-[0.9fr_1.1fr]">
            <div className="mx-auto">
              <svg
                width="300"
                height="250"
                viewBox="-40 -10 380 320"
                role="img"
                aria-label={`${suburb.name} is at ${suburb.canopy} per cent canopy against a community goal of ${suburb.goal} per cent`}
              >
                <circle cx="150" cy="150" r={RADIUS} fill="none" stroke="rgba(38,52,40,.08)" strokeWidth="20" />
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
                  strokeDashoffset={CIRCUMFERENCE * (1 - todayShare)}
                  transform="rotate(-90 150 150)"
                />
                <text
                  ref={valueRef}
                  x="150"
                  y="144"
                  textAnchor="middle"
                  fill="var(--ink)"
                  style={{ font: '600 54px Inter, sans-serif', letterSpacing: '-2.5px' }}
                >
                  {suburb.canopy.toFixed(1)}%
                </text>
                <text
                  ref={gainRef}
                  x="150"
                  y="174"
                  textAnchor="middle"
                  fill="var(--leaf)"
                  style={{ font: '500 13px Inter, sans-serif' }}
                >
                  today
                </text>
                <text
                  x="150"
                  y="196"
                  textAnchor="middle"
                  fill="var(--ink-3)"
                  style={{ font: '400 12px Inter, sans-serif' }}
                >
                  canopy, target {suburb.goal}% by {council.goalYear}
                </text>
              </svg>

              <div className="relative mx-auto -mt-1 w-full max-w-[300px] text-center">
                <p className="text-[12.5px] uppercase tracking-[0.1em] text-[var(--ink-3)]">
                  Trees planted as you scroll
                </p>
                <p className="relative mt-1 text-[40px] font-semibold leading-none tracking-[-0.04em] tabular-nums text-[var(--leaf)]">
                  <span ref={plantedRef}>0</span>
                  <span
                    ref={pulseRef}
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-9 top-1 text-[16px] font-medium opacity-0"
                  >
                    +
                  </span>
                </p>
                <p ref={remainingRef} className="mt-1.5 text-[13px] text-[var(--ink-3)]">
                  {treesNeeded} more to close the gap
                </p>
              </div>
            </div>

            <div>
              <SectionLabel>Your scroll, their street</SectionLabel>
              <h2 className="mt-3 max-w-[18ch] text-[32px] font-semibold leading-[1.06] tracking-[-0.04em] md:text-[42px]">
                <span className="line">
                  <span>Keep scrolling.</span>
                </span>
                <span className="line">
                  <span>
                    Watch {suburb.name} <span className="hl">fill in</span>.
                  </span>
                </span>
              </h2>
              <p className="reveal mt-4 max-w-[50ch] text-[15px] leading-relaxed text-[var(--ink-2)]">
                {suburb.name} sits at {suburb.canopy}% canopy against a {suburb.goal}% target for{' '}
                {council.goalYear}. Closing that gap across{' '}
                {suburb.canopyLevel === 'suburb'
                  ? `${suburb.name}'s streets and yards`
                  : `the City of ${council.name}`}{' '}
                takes about {treesNeeded.toLocaleString()} trees — roughly{' '}
                {perYear.toLocaleString()} a year from now until then. Every scroll plants some of
                them on the street plan behind this card.
              </p>

              <ul className="mt-6 space-y-2">
                {steps.map((step, index) => (
                  <li
                    key={step.title}
                    ref={(node) => {
                      stepRefs.current[index] = node
                    }}
                    data-on="false"
                    className="group flex items-center gap-3 rounded-full border border-[var(--line)] px-4 py-2 transition-colors duration-500 data-[on=true]:border-[var(--leaf-line)] data-[on=true]:bg-[var(--leaf-soft)]"
                  >
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[var(--sunk)] text-[var(--ink-3)] transition-colors duration-500 group-data-[on=true]:bg-[var(--leaf)] group-data-[on=true]:text-[var(--on-leaf)]">
                      <Check size={13} strokeWidth={2.5} />
                    </span>
                    <span className="flex-1 text-[14.5px] text-[var(--ink-2)] transition-colors duration-500 group-data-[on=true]:text-[var(--ink)]">
                      {step.title}
                    </span>
                    <span className="font-tech text-[12px] text-[var(--ink-3)]">{step.meta}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-6">
                <div className="relative h-[12px] w-full overflow-hidden rounded-full bg-[var(--sunk)]">
                  <span
                    ref={barRef}
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 rounded-full"
                    style={{ width: `${todayShare * 100}%`, background: 'var(--leaf)' }}
                  />
                </div>
                <div className="mt-2.5 flex justify-between text-[12px] text-[var(--ink-3)]">
                  <span>today {suburb.canopy}%</span>
                  <span>target {suburb.goal}%</span>
                </div>
              </div>

              <div className="mt-5">
                <InfoNote label="Where this target comes from">
                  <p className="text-[12px] leading-relaxed text-[var(--ink-3)]">
                    {council.goalBasis === 'council'
                      ? `The City of ${council.name} publishes a ${council.goal} per cent canopy target for ${council.goalYear}.`
                      : `The City of ${council.name} has no published canopy target, so the ${council.goal} per cent target for the ${council.region.toLowerCase()} region stands in.`}{' '}
                    {DATA_NOTES.goal}
                  </p>
                </InfoNote>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
