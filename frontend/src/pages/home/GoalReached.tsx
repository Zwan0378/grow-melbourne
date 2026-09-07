// Replaces the goal section when the suburb already sits above its canopy target.
import { useLayoutEffect, useRef } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

import { InfoNote } from '@/components/ui/InfoNote'
import { SectionLabel } from '@/components/ui/SectionLabel'
import { DATA_NOTES } from '@/data/councils'
import { useReveal } from '@/hooks/useReveal'
import { prefersReducedMotion, trackCardPointer } from '@/library/animationHelpers'
import { Fireworks } from '@/pages/home/Fireworks'
import type { Suburb } from '@/types'

gsap.registerPlugin(ScrollTrigger)

export function GoalReached({ suburb }: { suburb: Suburb }) {
  const council = suburb.council
  const { ref, state } = useReveal()
  const progress = useRef(0)

  useLayoutEffect(() => {
    if (prefersReducedMotion()) {
      progress.current = 1
      return
    }

    const context = gsap.context(() => {
      const media = gsap.matchMedia()

      media.add('(min-width: 768px) and (min-height: 700px)', () => {
        gsap.to(progress, {
          current: 1,
          ease: 'none',
          scrollTrigger: {
            trigger: ref.current,
            start: 'top 36px',
            end: '+=1600',
            pin: true,
            scrub: 0.6,
            anticipatePin: 1,
          },
        })
      })

      media.add('(max-width: 767px), (max-height: 699px)', () => {
        gsap.to(progress, {
          current: 1,
          ease: 'none',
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
  }, [ref])

  return (
    <section ref={ref} data-s={state} className="relative px-5 py-16 md:px-14 md:py-20">
      <div className="mx-auto max-w-[1240px]">
        <div
          className="card reveal relative overflow-hidden rounded-[var(--r-lg)] border border-[rgba(42,112,71,.2)] bg-[rgba(42,112,71,.05)] px-6 py-9 md:px-12 md:py-10"
          onMouseMove={trackCardPointer}
        >
          <div className="relative grid items-center gap-8 lg:grid-cols-[0.9fr_1.1fr]">
            <Fireworks progress={progress} seed={4127} className="h-[300px] w-full lg:h-full lg:min-h-[360px]" />

            <div>
              <SectionLabel>Ahead of the plan</SectionLabel>
              <h2 className="mt-3 max-w-[18ch] text-[32px] font-semibold leading-[1.06] tracking-[-0.04em] md:text-[42px]">
                <span className="line">
                  <span>Congratulations.</span>
                </span>
                <span className="line">
                  <span>
                    {suburb.name} is <span className="hl">already there</span>.
                  </span>
                </span>
              </h2>
              <p className="reveal mt-4 max-w-[46ch] text-[15px] leading-relaxed text-[var(--ink-2)]">
                Your community is already above the plan. {suburb.name} sits at {suburb.canopy}%
                canopy, ahead of the {suburb.goal}% target set for {council.goalYear}. Keep
                scrolling to celebrate.
              </p>

              <div className="mt-6">
                <div className="relative h-[12px] w-full overflow-hidden rounded-full bg-[var(--sunk)]">
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 w-full rounded-full"
                    style={{ background: 'var(--leaf)' }}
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
