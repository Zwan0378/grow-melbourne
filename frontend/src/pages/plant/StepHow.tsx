import { HOW_TO, spaceName } from '@/data/plantGuide'
import type { PlantMethod } from '@/data/plantGuide'
import type { GardenSpace } from '@/types'

interface StepHowProps {
  hidden: boolean
  space: GardenSpace | null
  method: PlantMethod
  onMethod: (method: PlantMethod) => void
  onCouncil: (opener: HTMLElement) => void
}

const METHODS: readonly { id: PlantMethod; label: string }[] = [
  { id: 'ground', label: 'In the ground' },
  { id: 'pot', label: 'In a pot' },
]

export function StepHow({ hidden, space, method, onMethod, onCouncil }: StepHowProps) {
  return (
    <section hidden={hidden} className="space-y-4">
      {space ? (
        <p className="rounded-xl bg-[var(--sunk)] px-3 py-2.5 text-[13px] text-[var(--ink-2)]">
          Matched to your space: {spaceName(space)}. Change it in step 1.
        </p>
      ) : (
        <div
          role="group"
          aria-label="How you'll plant"
          className="grid grid-cols-2 gap-1 rounded-full border border-[var(--line)] bg-[var(--sunk)] p-1"
        >
          {METHODS.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={method === option.id}
              onClick={() => onMethod(option.id)}
              className={`min-h-[44px] rounded-full text-[14px] font-semibold transition-colors ${
                method === option.id
                  ? 'bg-[var(--card)] text-[var(--ink)] shadow-[var(--shadow-card)]'
                  : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}

      <ol className="plant-howto space-y-3">
        {HOW_TO[method].map((step) => (
          <li key={step.title}>
            <div>
              <strong className="block text-[14.5px]">{step.title}</strong>
              {step.text && <p className="mt-0.5 text-[13.5px] text-[var(--ink-2)]">{step.text}</p>}
              {step.source && <span className="mt-0.5 block text-[12px] text-[var(--ink-3)]">{step.source}</span>}
            </div>
          </li>
        ))}
      </ol>

      {space === 'pots' && (
        <div className="space-y-2.5 rounded-[var(--r-sm)] border border-[var(--leaf-line)] bg-[var(--leaf-soft)] px-3.5 py-3">
          <p className="text-[13.5px] text-[var(--ink-2)]">
            <strong className="text-[var(--ink)]">Want a tree on your street too?</strong> Councils plant street trees on
            nature strips.
          </p>
          <button
            type="button"
            onClick={(event) => onCouncil(event.currentTarget)}
            className="min-h-[44px] rounded-full border border-[var(--leaf)] bg-[var(--card)] px-4 text-[14px] font-semibold text-[var(--leaf)] transition-colors hover:bg-[var(--leaf)] hover:text-[var(--on-leaf)]"
          >
            Ask your council
          </button>
        </div>
      )}
    </section>
  )
}
