import { Panel } from '@/components/ui/Panel'
import type { LatLng } from '@/types'

interface StepReviewProps {
  suburb: string
  point: LatLng
  reason: string
  description: string
  contact: string
  setContact: (contact: string) => void
}

export function StepReview({
  suburb,
  point,
  reason,
  description,
  contact,
  setContact,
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
          <h2 className="text-[20px] font-semibold tracking-[-0.02em]">Stay informed</h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--ink-2)]">
            Optional. Leave an email and we will tell you when the status of this report changes.
          </p>
          <label htmlFor="contact" className="mt-5 block text-[13px] font-medium text-[var(--ink-2)]">
            Email
          </label>
          <input
            id="contact"
            type="email"
            value={contact}
            onChange={(event) => setContact(event.target.value)}
            placeholder="you@example.com"
            className="field mt-2"
          />
          <p className="mt-4 text-[11.5px] leading-relaxed text-[var(--ink-3)]">
            Your report appears publicly with its location and description. Your email is never
            shown.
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
