// Step two: pick one problem category. There is no free-text field by design.
// 第二步：选择一个问题分类。刻意不提供自由文本输入框。
import { Check } from 'lucide-react'

import { Panel } from '@/components/ui/Panel'
import { REPORT_REASONS } from '@/data/reportReasons'

interface StepDescribeProps {
  reason: string
  setReason: (reason: string) => void
}

export function StepDescribe({ reason, setReason }: StepDescribeProps) {
  return (
    <Panel>
      <div className="p-7 md:p-9">
        <h2 className="text-[20px] font-semibold tracking-[-0.02em]">What is the problem?</h2>
        <p className="mt-2 max-w-[62ch] text-[13.5px] leading-relaxed text-[var(--ink-2)]">
          Choose the closest description. This is the only thing we record about the problem, so
          pick the one a council would act on.
        </p>

        <fieldset className="mt-7">
          <legend className="sr-only">Closest description</legend>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {REPORT_REASONS.map((option) => {
              const picked = reason === option
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => setReason(option)}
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
        </fieldset>
      </div>
    </Panel>
  )
}
