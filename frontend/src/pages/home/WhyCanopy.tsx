import { Droplets, HeartPulse, Sun, Trees } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { SectionLabel } from '@/components/ui/SectionLabel'
import { useReveal } from '@/hooks/useReveal'
import { trackCardPointer, type StyleWithVars } from '@/library/animation'

interface Reason {
  icon: LucideIcon
  title: string
  body: string
  tone: string
  wide?: boolean
}

const REASONS: Reason[] = [
  {
    icon: Sun,
    title: 'Heat',
    body: 'A street with mature canopy runs several degrees cooler than a bare one on the same afternoon. Asphalt and roofs hold that heat into the night, which is when it does the most harm.',
    tone: 'var(--heat)',
    wide: true,
  },
  {
    icon: HeartPulse,
    title: 'Health',
    body: 'Shade lowers heat stress for the people least able to avoid it: older residents, small children, and anyone who works or waits outdoors.',
    tone: 'var(--leaf)',
  },
  {
    icon: Droplets,
    title: 'Cooling',
    body: 'Trees cool by shading surfaces and by releasing water through their leaves. Both effects are strongest exactly when the day is hottest.',
    tone: 'var(--leaf-bright)',
  },
  {
    icon: Trees,
    title: 'Biodiversity',
    body: 'Connected canopy gives birds, possums and insects a way to move through the suburb instead of being stranded in isolated parks.',
    tone: 'var(--canopy-deep)',
    wide: true,
  },
]

export function WhyCanopy() {
  const { ref, state } = useReveal()

  return (
    <section
      data-home-section="why"
      ref={ref}
      data-s={state}
      id="why"
      className="relative scroll-mt-24 px-5 py-16 md:px-14 md:py-20"
    >
      <div className="mx-auto max-w-[1240px]">
        <div data-home-copy="why">
          <SectionLabel>Why canopy is the measure</SectionLabel>
          <h2 className="mt-4 max-w-[22ch] text-4xl font-semibold leading-[1.06] tracking-[-0.04em] md:text-[52px]">
            <span className="line">
              <span>Why the number</span>
            </span>
            <span className="line">
              <span>
                on that ring <span className="hl">matters</span>.
              </span>
            </span>
          </h2>
        </div>

        <div data-home-stage="why" className="mt-9">
          <div data-home-cards="why" className="grid gap-4 md:grid-cols-3">
            {REASONS.map((reason, index) => {
              const Icon = reason.icon
              return (
                <article
                  key={reason.title}
                  className={`card rise flex flex-col rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--card)] px-8 py-9 md:px-10 ${
                    reason.wide ? 'md:col-span-2' : ''
                  }`}
                  style={{ '--i': index } as StyleWithVars}
                  onMouseMove={trackCardPointer}
                >
                  <span
                    className="grid h-12 w-12 place-items-center rounded-[16px]"
                    style={{ background: 'var(--sunk)', color: reason.tone }}
                  >
                    <Icon size={21} strokeWidth={1.6} />
                  </span>
                  <h3 className="mt-6 text-[24px] font-semibold leading-[1.15] tracking-[-0.03em]">
                    {reason.title}
                  </h3>
                  <p
                    className={`mt-3 text-[15px] leading-relaxed text-[var(--ink-2)] ${
                      reason.wide ? 'max-w-[70ch]' : 'max-w-[42ch]'
                    }`}
                  >
                    {reason.body}
                  </p>
                </article>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
