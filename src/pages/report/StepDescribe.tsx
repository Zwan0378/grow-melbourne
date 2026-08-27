import { Footprints, Ruler, Sun } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { Panel } from '@/components/ui/Panel'
import { REPORT_REASONS } from '@/data/report'

interface Tip {
  icon: LucideIcon
  term: string
  body: string
}

const TIPS: Tip[] = [
  {
    icon: Footprints,
    term: 'Who walks past',
    body: 'A school run, a bus stop, a shopping strip. Councils prioritise the routes people cannot avoid.',
  },
  {
    icon: Sun,
    term: 'What it is like in summer',
    body: 'Bare asphalt at three in the afternoon is the case that gets a street on a planting list.',
  },
  {
    icon: Ruler,
    term: 'Whether there is room',
    body: 'A wide nature strip or an empty tree pit means the work can start without a redesign.',
  },
]

interface StepDescribeProps {
  reason: string
  setReason: (reason: string) => void
  description: string
  setDescription: (description: string) => void
}

export function StepDescribe({
  reason,
  setReason,
  description,
  setDescription,
}: StepDescribeProps) {
  return (
    <div className="grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
      <Panel>
        <div className="p-7 md:p-9">
          <h2 className="text-[20px] font-semibold tracking-[-0.02em]">What is the problem?</h2>

          <fieldset className="mt-5">
            <legend className="text-[13px] font-medium text-[var(--ink-2)]">
              Closest description
            </legend>
            <div className="mt-3 flex flex-wrap gap-2">
              {REPORT_REASONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setReason(option)}
                  aria-pressed={reason === option}
                  className={`rounded-full px-4 py-2 text-[13.5px] transition-colors ${
                    reason === option
                      ? 'bg-[var(--leaf)] text-[var(--on-leaf)]'
                      : 'border border-[var(--line)] text-[var(--ink-2)] hover:border-[var(--leaf-line)] hover:text-[var(--leaf)]'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="mt-7">
            <label htmlFor="desc" className="block text-[13px] font-medium text-[var(--ink-2)]">
              In your own words
            </label>
            <textarea
              id="desc"
              rows={6}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What is it like at this spot on a hot afternoon? Who walks past it? Is there room in the road reserve for a tree?"
              className="field mt-2 resize-y leading-relaxed"
            />
            <div className="mt-2 flex justify-between text-[11.5px] text-[var(--ink-3)]">
              <span>Local detail is what makes a report useful to the council.</span>
              <span className="font-tech">{description.trim().length}</span>
            </div>
          </div>
        </div>
      </Panel>

      <Panel>
        <div className="p-7">
          <h2 className="text-[20px] font-semibold tracking-[-0.02em]">What helps</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--ink-2)]">
            Reports that name the everyday use of a street get picked up first.
          </p>

          <ul className="mt-6 space-y-5">
            {TIPS.map((tip) => {
              const Icon = tip.icon
              return (
                <li key={tip.term} className="flex gap-3.5">
                  <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--leaf-soft)] text-[var(--leaf)]">
                    <Icon size={15} strokeWidth={1.9} />
                  </span>
                  <span>
                    <span className="block text-[14px] font-medium">{tip.term}</span>
                    <span className="mt-1 block text-[12.5px] leading-relaxed text-[var(--ink-3)]">
                      {tip.body}
                    </span>
                  </span>
                </li>
              )
            })}
          </ul>

          <p className="mt-7 text-[11.5px] leading-relaxed text-[var(--ink-3)]">
            Nothing you type here leaves your browser in this iteration.
          </p>
        </div>
      </Panel>
    </div>
  )
}
