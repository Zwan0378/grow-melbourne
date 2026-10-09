import type { ReactNode, Ref } from 'react'
import { ChevronUp, ListOrdered, Sprout } from 'lucide-react'

import { EXTRAS, STEPS } from '@/data/plantGuide'
import type { PlantStep } from '@/data/plantGuide'
import { ExtraIcon, StepNumber } from '@/pages/plant/GardenChips'

interface StepListProps {
  ref: Ref<HTMLElement>
  count: number
  expanded: boolean
  open: PlantStep | null
  onToggle: () => void
  onOpen: (step: PlantStep, opener: HTMLElement) => void
}

// every hotspot in the garden as a card: the three steps in order, then the guides and the council
export function StepList({ ref, count, expanded, open, onToggle, onOpen }: StepListProps) {
  const row = (id: PlantStep, icon: ReactNode, title: string, sub: string) => (
    <li key={id}>
      <button
        type="button"
        onClick={(event) => onOpen(id, event.currentTarget)}
        aria-current={open === id ? 'step' : undefined}
        className="plant-step"
      >
        {icon}
        <span className="flex min-w-0 flex-col leading-[1.25]">
          <span className="text-[14px] font-semibold">{title}</span>
          <span className="text-balance text-[12px] text-[var(--ink-3)]">{sub}</span>
        </span>
      </button>
    </li>
  )

  return (
    <nav
      ref={ref}
      aria-label="Plant at home"
      className={`plant-steps ${expanded ? '' : 'is-collapsed'} ${open ? 'is-panel-open' : ''}`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        aria-controls="plant-steps-list"
        className="flex min-h-[40px] w-full items-center gap-2 whitespace-nowrap py-1 pl-2.5 pr-1.5 text-[15px] font-semibold tracking-[-0.02em]"
      >
        <ListOrdered size={16} strokeWidth={2} className="shrink-0 text-[var(--leaf)]" />
        <span className="flex-1 text-left">Plant at home</span>
        <ChevronUp size={16} strokeWidth={2} className="plant-steps-chevron shrink-0 text-[var(--ink-3)]" />
      </button>
      <div id="plant-steps-list" inert={!expanded} className="plant-steps-list">
        <div className="min-h-0 overflow-hidden">
          <ol className="mt-1.5 space-y-1.5">
            {STEPS.map((step) => row(step.id, <StepNumber num={step.num} />, step.title, step.sub))}
          </ol>
          <ul className="mt-2 space-y-1.5 border-t border-[var(--line)] pt-2">
            {EXTRAS.map((extra) => row(extra.id, <ExtraIcon id={extra.id} />, extra.title, extra.sub))}
            {/* on a phone the card at the foot of the garden is not shown, so the list carries the way to the reader's plants */}
            <li className="md:hidden">
              <a href="#/plant/mine" className="plant-step">
                <span className="garden-chip-icon">
                  <Sprout size={17} strokeWidth={1.8} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col leading-[1.25]">
                  <span className="text-[14px] font-semibold">I planted</span>
                  <span className="text-balance text-[12px] text-[var(--ink-3)]">Your plants and when to water them</span>
                </span>
                {count > 0 && <span className="planted-count">{count}</span>}
              </a>
            </li>
          </ul>
        </div>
      </div>
    </nav>
  )
}
