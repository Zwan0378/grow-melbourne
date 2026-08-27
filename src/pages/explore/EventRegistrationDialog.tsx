import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'

import { CloseButton } from '@/components/ui/CloseButton'
import type { PlantingEvent } from '@/types'

const PARTY_SIZES = ['1', '2', '3', '4', '5 or more']

export function EventRegistrationDialog({ event, onClose }: { event: PlantingEvent; onClose: () => void }) {
  const [done, setDone] = useState(false)
  const [form, setForm] = useState({ name: '', email: '', people: '1' })

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  const valid = form.name.trim().length > 1 && /\S+@\S+\.\S+/.test(form.email)
  const placesLeft = event.spots - event.taken

  return (
    <div className="fixed inset-0 z-[900] flex items-center justify-center px-5">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="veil-in absolute inset-0 bg-[rgba(38,52,40,.42)] backdrop-blur-[3px]"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Register for ${event.title}`}
        className="sheet-in relative w-full max-w-[460px] overflow-hidden rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--card)] shadow-[var(--shadow-pop)]"
      >
        {done ? (
          <div className="px-8 py-12 text-center">
            <span className="tick-in mx-auto grid h-16 w-16 place-items-center rounded-full bg-[var(--leaf-soft)] text-[var(--leaf)]">
              <Check size={26} strokeWidth={2.5} />
            </span>
            <h2 className="mt-6 text-[28px] font-semibold leading-[1.1] tracking-[-0.035em]">
              You are registered
            </h2>
            <p className="mx-auto mt-3 max-w-[38ch] text-[14px] leading-relaxed text-[var(--ink-2)]">
              {event.date}, {event.time}. We have sent the details and a reminder to{' '}
              <span className="text-[var(--ink)]">{form.email}</span>.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-7 rounded-full bg-[var(--leaf)] px-6 py-3 text-[15px] font-medium text-[var(--on-leaf)]"
            >
              Back to the map
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (valid) setDone(true)
            }}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] px-7 py-5">
              <div>
                <p className="label">Register to attend</p>
                <h2 className="mt-2 text-[21px] font-semibold leading-[1.2] tracking-[-0.02em]">
                  {event.title}
                </h2>
                <p className="mt-1 text-[12.5px] text-[var(--ink-3)]">
                  {event.date} · {event.time}
                </p>
              </div>
              <CloseButton onClose={onClose} />
            </div>

            <div className="space-y-4 px-7 py-6">
              <div>
                <label htmlFor="rn" className="block text-[13px] font-medium text-[var(--ink-2)]">
                  Your name
                </label>
                <input
                  id="rn"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="field mt-2"
                  placeholder="First and last name"
                />
              </div>

              <div>
                <label htmlFor="re" className="block text-[13px] font-medium text-[var(--ink-2)]">
                  Email
                </label>
                <input
                  id="re"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="field mt-2"
                  placeholder="you@example.com"
                />
                <p className="mt-1.5 text-[11.5px] text-[var(--ink-3)]">
                  Used only to send the event details and one reminder.
                </p>
              </div>

              <div>
                <label htmlFor="rp" className="block text-[13px] font-medium text-[var(--ink-2)]">
                  People attending
                </label>
                <select
                  id="rp"
                  value={form.people}
                  onChange={(e) => setForm({ ...form, people: e.target.value })}
                  className="field mt-2"
                >
                  {PARTY_SIZES.map((size) => (
                    <option key={size}>{size}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-[var(--line)] px-7 py-5">
              <p className="text-[11.5px] leading-relaxed text-[var(--ink-3)]">
                {placesLeft > 0
                  ? `${placesLeft} places left`
                  : 'This session is full, you will join the waiting list'}
              </p>
              <button
                type="submit"
                disabled={!valid}
                className="rounded-full bg-[var(--leaf)] px-6 py-3 text-[15px] font-medium text-[var(--on-leaf)] transition-transform enabled:hover:scale-[1.02] disabled:opacity-40"
              >
                Confirm
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
