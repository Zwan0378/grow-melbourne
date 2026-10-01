import type { ReactNode, Ref } from 'react'
import { ChevronDown, ChevronUp, ListOrdered } from 'lucide-react'

import { EXTRAS, STEPS } from '@/data/plantGuide'
import type { PlantStep } from '@/data/plantGuide'
import { ExtraIcon, StepNumber } from '@/pages/plant/GardenChips'

interface StepListProps {
  ref: Ref<HTMLElement>
  expanded: boolean
  open: PlantStep | null
  done: ReadonlySet<PlantStep>
  onToggle: () => void
  onOpen: (step: PlantStep, opener: HTMLElement) => void
}

// every hotspot in the garden as a list: the three steps in order, then the guides and the council
export function StepList({ ref, expanded, open, done, onToggle, onOpen }: StepListProps) {
  const next = STEPS.find((step) => !done.has(step.id))?.id

  const row = (id: PlantStep, icon: ReactNode, title: string, sub: string, tag?: string) => (
    <li key={id}>
      <button
        type="button"
        onClick={(event) => onOpen(id, event.currentTarget)}
        aria-current={open === id ? 'step' : undefined}
        className={`plant-step ${tag ? 'is-next' : ''}`}
      >
        {icon}
        <span className="flex min-w-0 flex-col leading-[1.25]">
          {tag && <span className="plant-step-tag">{tag}</span>}
          <span className="text-[14px] font-semibold">{title}</span>
          <span className="text-balance text-[12px] text-[var(--ink-3)]">{sub}</span>
        </span>
      </button>
    </li>
  )

  return (
    <nav
      ref={ref}
      id="plant-steps"
      aria-label="Plant at home"
      className={`plant-steps ${expanded ? '' : 'is-collapsed'} ${open ? 'is-panel-open' : ''}`}
    >
      {expanded ? (
        <>
          <div className="flex items-center justify-between gap-2 pl-1.5">
            <h2 className="text-[15.5px] font-semibold tracking-[-0.02em]">Plant at home</h2>
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={true}
              aria-controls="plant-steps"
              aria-label="Hide the list"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[var(--line)] text-[var(--ink-2)] transition-colors hover:border-[var(--leaf-line)] hover:text-[var(--leaf)]"
            >
              <ChevronUp size={16} strokeWidth={2} className="plant-steps-chevron" />
            </button>
          </div>
          <ol className="mt-2 space-y-0.5">
            {STEPS.map((step) =>
              row(
                step.id,
                <StepNumber num={step.num} done={done.has(step.id)} />,
                step.title,
                step.sub,
                next === step.id ? (done.size ? 'Next' : 'Start here') : undefined,
              ),
            )}
          </ol>
          <ul className="mt-1.5 space-y-0.5 border-t border-[var(--line)] pt-1.5">
            {EXTRAS.map((extra) => row(extra.id, <ExtraIcon id={extra.id} />, extra.title, extra.sub))}
          </ul>
        </>
      ) : (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={false}
          aria-controls="plant-steps"
          className="flex min-h-[44px] items-center gap-2 py-1.5 pl-3.5 pr-3 text-[14px] font-semibold"
        >
          <ListOrdered size={16} strokeWidth={2} className="text-[var(--leaf)]" />
          Plant at home
          <ChevronDown size={16} strokeWidth={2} className="plant-steps-chevron text-[var(--ink-3)]" />
        </button>
      )}
    </nav>
  )
}
