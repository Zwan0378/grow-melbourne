import { MONTHS, isSummer, monthStatus } from '@/data/plantGuide'

interface StepWhenProps {
  hidden: boolean
  month: number
  now: number
  garden: boolean
  onMonth: (month: number) => void
}

export function StepWhen({ hidden, month, now, garden, onMonth }: StepWhenProps) {
  const status = monthStatus(month)
  const warn = status.kind !== 'in'

  return (
    <section hidden={hidden} className="space-y-4">
      <p className="text-[14.5px] leading-relaxed text-[var(--ink-2)]">
        Melbourne's planting window runs from autumn to the end of spring. Avoid planting in summer.
      </p>
      <p className="text-[12.5px] text-[var(--ink-3)]">Source: Australian Plants Society Victoria</p>

      <div role="group" aria-label="Pick a month" className="grid grid-cols-12 gap-1">
        {MONTHS.map((name, index) => (
          <button
            key={name}
            type="button"
            aria-pressed={month === index + 1}
            aria-label={index + 1 === now ? `${name}, this month` : name}
            onClick={() => onMonth(index + 1)}
            className={`plant-month ${isSummer(index + 1) ? 'is-summer' : ''}`}
          >
            {name[0]}
            {index + 1 === now && (
              <span className="font-sans text-[9px] font-semibold uppercase tracking-[0.06em] text-[var(--leaf)]">Now</span>
            )}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-[var(--ink-3)]">
        <span className="flex items-center gap-1.5">
          <span className="plant-month h-3 w-3 min-h-0 rounded-[4px]" />
          Planting window
        </span>
        <span className="flex items-center gap-1.5">
          <span className="plant-month is-summer h-3 w-3 min-h-0 rounded-[4px]" />
          Summer
        </span>
      </div>

      <div
        aria-live="polite"
        className={`rounded-[var(--r-sm)] border px-3.5 py-3 ${
          warn ? 'border-[var(--warn-line)] bg-[var(--warn-soft)]' : 'border-[var(--leaf-line)] bg-[var(--leaf-soft)]'
        }`}
      >
        <strong className="block text-[15px]">{status.heading}</strong>
        <p className="mt-0.5 text-[13.5px] text-[var(--ink-2)]">{status.text}</p>
      </div>

      {garden && <p className="text-[12.5px] text-[var(--ink-3)]">The garden shows the light for the month you pick.</p>}
    </section>
  )
}
