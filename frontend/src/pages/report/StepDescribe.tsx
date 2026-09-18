import { useState } from 'react'
import { Check, CircleAlert } from 'lucide-react'

import { Panel } from '@/components/ui/Panel'
import { MAX_REASONS, REPORT_REASONS } from '@/data/reportReasons'

interface StepDescribeProps {
  reasons: string[]
  setReasons: (reasons: string[]) => void
}

export function StepDescribe({ reasons, setReasons }: StepDescribeProps) {
  const [full, setFull] = useState(false)

  const toggle = (option: string) => {
    setFull(false)
    if (reasons.includes(option)) {
      setReasons(reasons.filter((picked) => picked !== option))
      return
    }
    if (reasons.length >= MAX_REASONS) {
      setFull(true)
      return
    }
    setReasons([...reasons, option])
  }

  return (
    <Panel>
      <div className="p-7 md:p-9">
        <h2 className="text-[20px] font-semibold tracking-[-0.02em]">What is the problem?</h2>
        <p className="mt-2 max-w-[62ch] text-[13.5px] leading-relaxed text-[var(--ink-2)]">
          Pick up to {MAX_REASONS} descriptions. This is the only thing we record about the problem,
          so pick the ones a council would act on. Tap again to unpick.
        </p>

        <fieldset className="mt-7">
          <legend className="sr-only">Closest descriptions</legend>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {REPORT_REASONS.map((option) => {
              const picked = reasons.includes(option)
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => toggle(option)}
                  aria-pressed={picked}
                  className={`flex min-h-[68px] items-center justify-between gap-3 rounded-[14px] border px-5 py-4 text-left text-[14px] leading-snug transition-colors ${
                    picked
                      ? 'border-[var(--leaf)] bg-[var(--leaf)] text-[var(--on-leaf)]'
                      : 'border-[var(--line)] bg-[var(--field)] text-[var(--ink-2)] hover:border-[var(--leaf-line)] hover:text-[var(--leaf)]'
                  }`}
                >
                  <span>{option}</span>
                  {picked && <Check size={16} strokeWidth={2.5} className="shrink-0" />}
                </button>
              )
            })}
          </div>

          {full && (
            <p
              role="status"
              className="fade-up mt-4 flex items-start gap-2 text-[13px] leading-relaxed text-[var(--heat)]"
            >
              <CircleAlert size={14} strokeWidth={2} className="mt-[3px] shrink-0" />
              <span>That is {MAX_REASONS} already. Unpick one to choose another.</span>
            </p>
          )}
        </fieldset>
      </div>
    </Panel>
  )
}
