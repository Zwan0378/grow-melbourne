// Closing cards that send the reader to the Explore map or the Report form.
// 结尾卡片，引导读者去 Explore 地图或 Report 表单。
import { ArrowUpRight } from 'lucide-react'

import { useReveal } from '@/hooks/useReveal'
import { trackCardPointer, type StyleWithVars } from '@/utilities/motion'
import type { Suburb } from '@/types'

export function NextSteps({ suburb }: { suburb: Suburb }) {
  const { ref, state } = useReveal()

  return (
    <section ref={ref} data-s={state} className="px-5 py-16 md:px-14 md:py-24">
      <div className="mx-auto grid max-w-[1240px] gap-4 lg:grid-cols-2">
        <a
          href="#/explore"
          className="card rise group relative flex min-h-[300px] flex-col overflow-hidden rounded-[var(--r-lg)] p-10 md:p-12"
          style={
            {
              background: 'linear-gradient(155deg,#215C3C 0%,#2A7047 55%,#3E9A63 100%)',
              '--i': 0,
            } as StyleWithVars
          }
          onMouseMove={trackCardPointer}
        >
          <span
            aria-hidden="true"
            className="breathe pointer-events-none absolute -left-24 -top-28 h-[420px] w-[420px] rounded-full"
            style={{
              background: 'radial-gradient(closest-side, rgba(255,253,248,.24), transparent 76%)',
            }}
          />
          <h3 className="relative mt-auto max-w-[18ch] text-[30px] font-semibold leading-[1.12] tracking-[-0.035em] text-[var(--on-leaf)]">
            See where {suburb.name} needs trees most
          </h3>
          <p className="relative mt-3 max-w-[46ch] text-[15.5px] leading-relaxed text-[rgba(255,253,248,.78)]">
            Every location residents have reported, scored against canopy, heat and disadvantage.
          </p>
          <span className="relative mt-7 inline-flex w-fit items-center gap-3 rounded-full border border-[rgba(255,253,248,.3)] bg-[rgba(255,253,248,.14)] px-6 py-3 text-[15px] font-medium text-[var(--on-leaf)] transition-colors group-hover:bg-[rgba(255,253,248,.24)]">
            Open the map
            <ArrowUpRight size={16} strokeWidth={2} />
          </span>
        </a>

        <a
          href="#/report"
          className="card rise group flex min-h-[300px] flex-col rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--card)] p-10 md:p-12"
          style={{ '--i': 1 } as StyleWithVars}
          onMouseMove={trackCardPointer}
        >
          <h3 className="mt-auto max-w-[18ch] text-[30px] font-semibold leading-[1.12] tracking-[-0.035em]">
            Know a street with no shade?
          </h3>
          <p className="mt-3 max-w-[46ch] text-[15.5px] leading-relaxed text-[var(--ink-2)]">
            Report it in three steps. Your council and your neighbours see it on the same map.
          </p>
          <span className="mt-7 inline-flex w-fit items-center gap-3 rounded-full bg-[var(--leaf)] px-6 py-3 text-[15px] font-medium text-[var(--on-leaf)] transition-transform group-hover:scale-[1.02]">
            Report a location
            <ArrowUpRight size={16} strokeWidth={2} />
          </span>
        </a>
      </div>
    </section>
  )
}
