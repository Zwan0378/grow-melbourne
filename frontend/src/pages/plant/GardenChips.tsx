import type { ReactNode } from 'react'
import { BookOpen, Sprout } from 'lucide-react'

import { EXTRAS, SPACES, STEPS } from '@/data/plantGuide'
import type { PlantStep } from '@/data/plantGuide'
import type { StyleWithVars } from '@/library/animation'
import type { GardenTarget } from '@/library/garden/garden'
import type { GardenSpace } from '@/types'

export function ExtraIcon({ id }: { id: 'guide' | 'council' }) {
  const Icon = id === 'guide' ? BookOpen : Sprout
  return (
    <span className="garden-chip-icon">
      <Icon size={17} strokeWidth={1.8} />
    </span>
  )
}

export function StepNumber({ num }: { num: string }) {
  return <span className="step-num">{num}</span>
}

interface GardenChipsProps {
  labels: Map<GardenTarget, HTMLElement>
  ready: boolean
  open: PlantStep | null
  space: GardenSpace | null
  hover: GardenTarget | null
  nudge: number
  onOpen: (step: PlantStep, opener: HTMLElement) => void
  onSpace: (space: GardenSpace) => void
  onHover: (target: GardenTarget | null) => void
}

export function GardenChips({
  labels,
  ready,
  open,
  space,
  hover,
  nudge,
  onOpen,
  onSpace,
  onHover,
}: GardenChipsProps) {
  const hot = (id: GardenTarget, shown: boolean, extra: string, children: ReactNode, delay = 0) => (
    <div
      key={id}
      ref={(element) => {
        if (element) labels.set(id, element)
      }}
      hidden={!ready || !shown}
      data-hot={id}
      className={`garden-hot ${extra} ${hover === id ? 'is-hover' : ''}`}
      style={{ '--delay': `${delay}ms` } as StyleWithVars}
    >
      <span className="garden-hot-stem" />
      <span className="garden-hot-dot" />
      {children}
    </div>
  )

  const pointer = (id: GardenTarget) => ({
    onPointerEnter: () => onHover(id),
    onPointerLeave: () => onHover(null),
    onFocus: () => onHover(id),
    onBlur: () => onHover(null),
  })

  // chips other than the open step fade back while a panel is open
  const state = (id: PlantStep) => (open === id ? 'is-active' : open ? 'is-dim' : '')
  // step 1 leaves only the three space chips on the garden, and the walkthrough in step 3 has it to itself
  const chosen = open === 'what' || open === 'how'

  return (
    <div className={`pointer-events-none absolute inset-0 ${open ? 'is-panel-open' : ''}`}>
      {STEPS.map((step, index) =>
        hot(
          step.id,
          !chosen,
          state(step.id),
          <button
            type="button"
            className="garden-chip"
            aria-label={`Step ${step.num}, ${step.title}: ${step.sub}`}
            onClick={(event) => onOpen(step.id, event.currentTarget)}
            {...pointer(step.id)}
          >
            <StepNumber key={step.id === 'what' ? nudge : 0} num={step.num} />
            <span className="flex flex-col leading-[1.2]">
              <span className="text-[14px] font-semibold max-md:text-[13px]">{step.title}</span>
              <span className="garden-chip-sub">{step.sub}</span>
            </span>
          </button>,
          200 + index * 220,
        ),
      )}

      {SPACES.map((option) =>
        hot(
          option.id,
          open === 'what' && (!space || space === option.id),
          `garden-zone ${space === option.id ? 'is-selected' : ''}`,
          <button type="button" className="garden-chip" onClick={() => onSpace(option.id)} {...pointer(option.id)}>
            {option.title}
          </button>,
        ),
      )}

      {EXTRAS.map((extra) =>
        hot(
          extra.id,
          !chosen,
          state(extra.id),
          <button
            type="button"
            className="garden-chip"
            aria-label={`${extra.title}: ${extra.sub}`}
            onClick={(event) => onOpen(extra.id, event.currentTarget)}
            {...pointer(extra.id)}
          >
            <ExtraIcon id={extra.id} />
            <span className="flex flex-col leading-[1.2]">
              <span className="text-[14px] font-semibold max-md:text-[13px]">{extra.title}</span>
              <span className="garden-chip-sub">{extra.sub}</span>
            </span>
          </button>,
        ),
      )}
    </div>
  )
}
