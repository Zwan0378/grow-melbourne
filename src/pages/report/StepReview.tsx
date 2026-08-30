import { Panel } from '@/components/ui/Panel'
import type { LatLng } from '@/types'

interface StepReviewProps {
  suburb: string
  point: LatLng
  reason: string
  description: string
}

export function StepReview({
  suburb,
  point,
  reason,
  description,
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
            <ReviewRow term="Description" value={description} wrap />
          </dl>
        </div>
      </Panel>

      <Panel>
        <div className="p-7">
          <h2 className="text-[20px] font-semibold tracking-[-0.02em]">What we store</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--ink-2)]">
            The location you picked, the problem you chose and the sentence you wrote. Nothing about
            you.
          </p>
          <p className="mt-4 text-[11.5px] leading-relaxed text-[var(--ink-3)]">
            Reports about the same place are grouped into one point on the map. Your description may
            appear there and in the petition residents can print, so leave out names and addresses.
          </p>
        </div>
      </Panel>
    </div>
  )
}

function ReviewRow({ term, value, wrap }: { term: string; value: string; wrap?: boolean }) {
  return (
    <div className="grid grid-cols-[120px_1fr] gap-4 py-4">
      <dt className="text-[13px] text-[var(--ink-3)]">{term}</dt>
      <dd className={`text-[14px] leading-relaxed text-[var(--ink)] ${wrap ? '' : 'truncate'}`}>
        {value}
      </dd>
    </div>
  )
}
