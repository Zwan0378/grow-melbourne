// Step three: confirm the entry and show what the platform does and does not store.
// 第三步：确认填写内容，并说明平台会存什么、不会存什么。
import { Panel } from '@/components/ui/Panel'
import type { LatLng } from '@/types'

interface StepReviewProps {
  suburb: string
  point: LatLng
  reason: string
}

export function StepReview({
  suburb,
  point,
  reason,
}: StepReviewProps) {
  return (
    <div className="grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
      <Panel>
        <div className="p-7 md:p-9">
          <h2 className="text-[20px] font-semibold tracking-[-0.02em]">Check your report</h2>
          <dl className="mt-6 divide-y divide-[var(--line)]">
            <ReviewRow
              term="Location"
              value={`${suburb} · ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`}
            />
            <ReviewRow term="Problem" value={reason} />
          </dl>
        </div>
      </Panel>

      <Panel>
        <div className="p-7">
          <h2 className="text-[20px] font-semibold tracking-[-0.02em]">Privacy</h2>
          <p className="mt-3 text-[14px] font-medium leading-relaxed text-[var(--ink)]">
            This platform records what you are asking for, not who you are.
          </p>
          <p className="mt-3 text-[13px] leading-relaxed text-[var(--ink-2)]">
            No name, no email address, no phone number, no account. A report is a location and a
            category — the request itself, and nothing that could identify the person who made it.
          </p>
          <p className="mt-3 text-[12px] leading-relaxed text-[var(--ink-3)]">
            Reports about the same place are grouped into one point on the map, so what reaches the
            council is a collective request rather than an individual.
          </p>
        </div>
      </Panel>
    </div>
  )
}

function ReviewRow({ term, value }: { term: string; value: string }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-4 py-4">
      <dt className="text-[13px] text-[var(--ink-3)]">{term}</dt>
      <dd className="truncate text-[14px] leading-relaxed text-[var(--ink)]">
        {value}
      </dd>
    </div>
  )
}
