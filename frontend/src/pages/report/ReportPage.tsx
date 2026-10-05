import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { MapLibreMap } from 'maplibre-gl'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'

import { submitReport } from '@/library/api'
import { REASON_SEP } from '@/data/reportReasons'
import { streetAt } from '@/library/search/addressSearch'
import { withinMelbourne } from '@/library/map/mapSetup'
import { reportKey, suburbForReport } from '@/library/search/suburbSearch'
import { ReportSubmitted } from '@/pages/report/ReportSubmitted'
import { StepDescribe } from '@/pages/report/StepDescribe'
import { StepLocation } from '@/pages/report/StepLocation'
import { StepReview } from '@/pages/report/StepReview'
import type { LatLng, Spot, Suburb } from '@/types'

const STEPS = ['Choose the location', 'Describe the problem', 'Check and send']
const DUPLICATE_RADIUS_M = 150

interface ReportPageProps {
  open: boolean
  canopy: boolean
  query: string
  from: RefObject<MapLibreMap | null>
  point: LatLng | null
  setPoint: (point: LatLng) => void
  spots: Spot[]
  onSubmitted: () => void
}

export function ReportPage({ open, canopy, query, from, point, setPoint, spots, onSubmitted }: ReportPageProps) {
  const [step, setStep] = useState(0)
  const [green, setGreen] = useState(canopy)
  const [jump, setJump] = useState(query)
  const [reasons, setReasons] = useState<string[]>([])
  const [submitted, setSubmitted] = useState<{ reference: string; suburb: string } | null>(null)
  const [sending, setSending] = useState(false)
  const [failed, setFailed] = useState(false)
  const [refused, setRefused] = useState(false)
  const sendRef = useRef(0)
  useEffect(() => {
    if (!open) sendRef.current += 1
  }, [open])
  const [wasOpen, setWasOpen] = useState(open)
  if (wasOpen !== open) {
    setWasOpen(open)
    if (open) {
      setGreen(canopy)
      setJump(query)
      // a pin brought in from outside stays held until the map has checked it
      setRefused(!!point)
    } else {
      setStep(0)
      setReasons([])
      setSubmitted(null)
      setSending(false)
      setFailed(false)
      setRefused(false)
    }
  }

  // the suburb (and so the council) the pin belongs to; async because the council boundaries load on demand
  const [resolved, setResolved] = useState<{ point: LatLng; suburb: Suburb | null } | null>(null)
  useEffect(() => {
    if (!point || !withinMelbourne(point)) return
    let live = true
    suburbForReport(point).then((suburb) => {
      if (live) setResolved({ point, suburb })
    })
    return () => {
      live = false
    }
  }, [point])
  const nearest = point && resolved?.point === point ? resolved.suburb : null

  const duplicates = useMemo(() => {
    if (!point) return []
    return spots.filter((spot) => {
      const x = (spot.lng - point.lng) * 88_000
      const y = (spot.lat - point.lat) * 111_000
      return Math.hypot(x, y) < DUPLICATE_RADIUS_M
    })
  }, [point, spots])

  const canContinue =
    step === 0 ? !!point && !!nearest && !refused : step === 1 ? reasons.length > 0 : true

  const submit = async () => {
    const send = ++sendRef.current
    const live = () => send === sendRef.current
    setSending(true)
    setFailed(false)
    const at = point!
    const suburb = nearest!
    const street = await streetAt(at).catch(() => null)
    if (!live()) return
    try {
      const result = await submitReport({
        lat: at.lat,
        lng: at.lng,
        street,
        reason: reasons.join(REASON_SEP),
        suburbKey: reportKey(suburb),
      })
      onSubmitted()
      if (live()) setSubmitted({ reference: result.reference, suburb: suburb.name })
    } catch {
      if (live()) setFailed(true)
    } finally {
      if (live()) setSending(false)
    }
  }

  if (submitted) {
    return (
      <ReportSubmitted
        reference={submitted.reference}
        suburb={submitted.suburb}
        onAnother={() => {
          setSubmitted(null)
          setStep(0)
          setReasons([])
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
        disabled={sending}
        onClick={() => setStep((current) => current - 1)}
        className="flex items-center gap-2 rounded-full border border-[rgba(217,45,32,.26)] bg-[rgba(217,45,32,.10)] px-6 py-3 text-[15px] text-[var(--heat)] transition-colors enabled:hover:border-[rgba(217,45,32,.5)] enabled:hover:bg-[rgba(217,45,32,.2)] disabled:opacity-40"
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
                  disabled={sending || index > step}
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
              jump={jump}
              setJump={setJump}
              open={open}
              from={from}
              suburb={nearest?.name}
              duplicates={duplicates}
              actions={<div className="flex justify-center">{advance}</div>}
              onRefusal={setRefused}
            />
          )}
          {step === 1 && (
            <StepDescribe reasons={reasons} setReasons={setReasons} />
          )}
          {step === 2 && (
            <StepReview
              suburb={nearest!.name}
              point={point!}
              reasons={reasons}
            />
          )}

          {step > 0 && <div className="mt-auto pt-6">{actions}</div>}
        </div>
      </section>
    </div>
  )
}
