// Report form. Lives inside the card on the Explore page and submits the report.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'

import { submitReport } from '@/library/api'
import { streetAt } from '@/library/search/addressSearch'
import { withinMelbourne } from '@/library/map/mapSetup'
import { suburbAt, suburbKey } from '@/library/search/suburbSearch'
import { ReportSubmitted } from '@/pages/report/ReportSubmitted'
import { StepDescribe } from '@/pages/report/StepDescribe'
import { StepLocation } from '@/pages/report/StepLocation'
import { StepReview } from '@/pages/report/StepReview'
import type { LatLng, Spot } from '@/types'

const STEPS = ['Choose the location', 'Describe the problem', 'Check and send']
const DUPLICATE_RADIUS_M = 150

interface ReportPageProps {
  open: boolean
  canopy: boolean
  // The Explore page's spots, for the duplicate warning; onSubmitted asks it to reload them.
  spots: Spot[]
  onSubmitted: () => void
}

// Mounted all the time inside the Explore card, hidden while `open` is false. Opening
// copies the Explore page's map mode (`canopy`); closing clears the form for next time.
export function ReportPage({ open, canopy, spots, onSubmitted }: ReportPageProps) {
  const [step, setStep] = useState(0)
  const [green, setGreen] = useState(canopy)
  const [point, setPoint] = useState<LatLng | null>(null)
  const [reason, setReason] = useState('')
  const [reference, setReference] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState(false)
  // Counts submissions; closing the card bumps it, so a result arriving later is dropped.
  const sendRef = useRef(0)
  useEffect(() => {
    if (!open) sendRef.current += 1
  }, [open])
  const [wasOpen, setWasOpen] = useState(open)
  if (wasOpen !== open) {
    setWasOpen(open)
    if (open) {
      setGreen(canopy)
    } else {
      setStep(0)
      setPoint(null)
      setReason('')
      setReference(null)
      setSending(false)
      setFailed(false)
    }
  }

  // Same box the API accepts, so a pin just outside it is refused here, not on submit.
  const nearest = useMemo(() => (point && withinMelbourne(point) ? suburbAt(point.lat, point.lng) : null), [point])

  const duplicates = useMemo(() => {
    if (!point) return []
    return spots.filter((spot) => {
      const x = (spot.lng - point.lng) * 88_000
      const y = (spot.lat - point.lat) * 111_000
      return Math.hypot(x, y) < DUPLICATE_RADIUS_M
    })
  }, [point, spots])

  const canContinue =
    step === 0 ? !!point && !!nearest : step === 1 ? !!reason : true

  // The street comes from the pin, so the report reads as an address; none is fine too.
  const submit = async () => {
    const send = ++sendRef.current
    const live = () => send === sendRef.current
    setSending(true)
    setFailed(false)
    const at = point!
    const street = await streetAt(at).catch(() => null)
    if (!live()) return
    try {
      const result = await submitReport({ lat: at.lat, lng: at.lng, street, reason, suburbKey: suburbKey(nearest!.name) })
      onSubmitted()
      if (live()) setReference(result.reference)
    } catch {
      if (live()) setFailed(true)
    } finally {
      if (live()) setSending(false)
    }
  }

  if (reference) {
    return (
      <ReportSubmitted
        reference={reference}
        suburb={nearest!.name}
        onAnother={() => {
          setReference(null)
          setStep(0)
          setPoint(null)
          setReason('')
        }}
      />
    )
  }

  const advance = (
    <button
      type="button"
      onClick={() => (step === 2 ? submit() : setStep((current) => current + 1))}
      disabled={!canContinue || sending}
      className="flex items-center gap-2.5 rounded-full bg-[var(--leaf)] px-7 py-3 text-[15px] font-medium text-[var(--on-leaf)] transition-transform enabled:hover:scale-[1.02] disabled:opacity-40"
    >
      {step === 2 ? (sending ? 'Sending' : 'Submit report') : 'Continue'}
      <ArrowRight size={15} strokeWidth={2} />
    </button>
  )

  const actions = (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <button
        type="button"
        onClick={() => setStep((current) => current - 1)}
        className="flex items-center gap-2 rounded-full border border-[rgba(217,45,32,.26)] bg-[rgba(217,45,32,.10)] px-6 py-3 text-[15px] text-[var(--heat)] transition-colors hover:border-[rgba(217,45,32,.5)] hover:bg-[rgba(217,45,32,.2)]"
      >
        <ArrowLeft size={15} strokeWidth={1.75} />
        Back
      </button>
      <div className="flex items-center gap-4">
        {failed && (
          <p className="text-[12.5px] text-[var(--heat)]">
            The report did not send. Try again in a moment.
          </p>
        )}
        {advance}
      </div>
    </div>
  )

  return (
    <div className="flex h-full flex-col">
      <section className="relative shrink-0 px-5 pb-4 pt-6 md:px-8 md:pt-7">
        <span
          aria-hidden="true"
          className="breathe pointer-events-none absolute inset-x-0 top-0 -z-0 mx-auto h-[320px] max-w-[900px]"
          style={{
            background:
              'radial-gradient(closest-side, rgba(62,154,99,.15) 0%, rgba(62,154,99,.05) 48%, transparent 78%)',
          }}
        />

        <div className="relative flex flex-wrap items-end justify-between gap-x-8 gap-y-4 pr-14">
          {step === 0 && (
            <h1 className="max-w-[19ch] text-[30px] font-semibold leading-[1.06] tracking-[-0.042em] md:text-[40px]">
              Tell us where a tree <span className="hl">belongs</span>.
            </h1>
          )}

          <ol className="flex flex-wrap items-center gap-x-3 gap-y-3">
            {STEPS.map((label, index) => (
              <li key={label} className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => index < step && setStep(index)}
                  disabled={index > step}
                  className={`flex items-center gap-2.5 rounded-full py-1.5 pl-1.5 pr-5 text-[14px] transition-colors ${
                    index === step
                      ? 'bg-[var(--leaf)] text-[var(--on-leaf)]'
                      : index < step
                        ? 'text-[var(--ink-2)] hover:bg-[var(--sunk)]'
                        : 'text-[var(--ink-3)]'
                  }`}
                >
                  <span
                    className="grid h-8 w-8 place-items-center rounded-full text-[13px] font-medium"
                    style={{
                      background:
                        index < step
                          ? 'rgba(62,154,99,.16)'
                          : index === step
                            ? 'rgba(255,253,248,.22)'
                            : 'var(--sunk)',
                      color: index < step ? 'var(--leaf)' : 'inherit',
                    }}
                  >
                    {index < step ? <Check size={13} strokeWidth={2.5} /> : index + 1}
                  </span>
                  {label}
                </button>
                {index < STEPS.length - 1 && (
                  <span aria-hidden="true" className="h-px w-6 bg-[var(--line)] max-sm:hidden" />
                )}
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="flex min-h-0 flex-1 flex-col px-5 pb-5 md:px-8 md:pb-8">
        <div className="flex min-h-0 flex-1 flex-col">
          {step === 0 && (
            <StepLocation
              point={point}
              setPoint={setPoint}
              green={green}
              setGreen={setGreen}
              suburb={nearest?.name}
              duplicates={duplicates}
              actions={<div className="flex justify-center">{advance}</div>}
            />
          )}
          {step === 1 && (
            <StepDescribe reason={reason} setReason={setReason} />
          )}
          {step === 2 && (
            <StepReview
              suburb={nearest!.name}
              point={point!}
              reason={reason}
            />
          )}

          {step > 0 && <div className="mt-auto pt-6">{actions}</div>}
        </div>
      </section>
    </div>
  )
}
