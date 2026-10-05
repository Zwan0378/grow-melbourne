import { MONTHS, SEASONS, seasonOf } from '@/data/plantGuide'

interface StepWhenProps {
  hidden: boolean
  month: number
  now: number
  garden: boolean
  onMonth: (month: number) => void
}

export function StepWhen({ hidden, month, now, garden, onMonth }: StepWhenProps) {
  const season = SEASONS[seasonOf(month)]

  return (
    <section className={hidden ? 'hidden' : 'flex min-h-full flex-col gap-5'}>
      <div role="group" aria-label="Pick a month" className="grid grid-cols-12 gap-1">
        {MONTHS.map((name, index) => (
          <button
            key={name}
            type="button"
            aria-pressed={month === index + 1}
            aria-label={index + 1 === now ? `${name}, this month` : name}
            onClick={() => onMonth(index + 1)}
            className={`plant-month ${seasonOf(index + 1) === 'summer' ? 'is-summer' : ''}`}
          >
            {name[0]}
            {index + 1 === now && (
              <span className="font-sans text-[9px] font-semibold uppercase tracking-[0.06em] text-[var(--leaf)]">Now</span>
            )}
          </button>
        ))}
      </div>

      <div
        aria-live="polite"
        className={`flex flex-1 flex-col justify-center gap-5 rounded-[22px] border px-5 py-6 ${
          season.hard ? 'border-[var(--warn-line)] bg-[var(--warn-soft)]' : 'border-[var(--leaf-line)] bg-[var(--leaf-soft)]'
        }`}
      >
        <div>
          <p className="font-tech text-[13px] uppercase tracking-[0.08em] text-[var(--ink-3)]">
            {MONTHS[month - 1]} · {season.months}
          </p>
          <h3 className="mt-1 text-[32px] font-semibold leading-none tracking-[-0.03em]">{season.title}</h3>
          <p className={`mt-2 text-[19px] font-semibold tracking-[-0.01em] ${season.hard ? 'text-[var(--heat)]' : 'text-[var(--leaf)]'}`}>
            {season.verdict}
          </p>
        </div>
        <ul className="space-y-3.5">
          {season.advice.map((line) => (
            <li key={line} className="flex gap-3 text-[15.5px] leading-snug text-[var(--ink)]">
              <span className={`mt-[9px] h-2 w-2 shrink-0 rounded-full ${season.hard ? 'bg-[var(--heat)]' : 'bg-[var(--leaf)]'}`} />
              {line}
            </li>
          ))}
        </ul>
      </div>

      <p className="text-[13px] text-[var(--ink-3)]">
        Planting window: Australian Plants Society Victoria.{garden && ' The garden shows the light for the month you pick.'}
      </p>
    </section>
  )
}
