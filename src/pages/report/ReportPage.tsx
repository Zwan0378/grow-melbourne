import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'

import { Footer } from '@/components/layout/Footer'
import { NavBar } from '@/components/layout/NavBar'
import { MAP_ITEMS } from '@/data/mapItems'
import { MAP_SUBURBS } from '@/data/mapSuburbs'
import { REPORT_REASONS } from '@/data/report'
import { useDarkNavInk } from '@/hooks/useDarkNavInk'
import { ReportSubmitted } from '@/pages/report/ReportSubmitted'
import { StepDescribe } from '@/pages/report/StepDescribe'
import { StepLocation } from '@/pages/report/StepLocation'
import { StepReview } from '@/pages/report/StepReview'
import type { LatLng } from '@/types'

const STEPS = ['Choose the location', 'Describe the problem', 'Check and send']
const DUPLICATE_RADIUS_M = 150
const MIN_DESCRIPTION = 15

export function ReportPage() {
  const [step, setStep] = useState(0)
  const [point, setPoint] = useState<LatLng | null>(null)
  const [reason, setReason] = useState(REPORT_REASONS[0])
  const [description, setDescription] = useState('')
  const [contact, setContact] = useState('')
  const [reference, setReference] = useState<string | null>(null)

  useDarkNavInk()

  const nearest = useMemo(() => {
    if (!point) return null
    let closest = MAP_SUBURBS[0]
    let best = Infinity
    for (const suburb of MAP_SUBURBS) {
      const distance = (suburb.lat - point.lat) ** 2 + (suburb.lng - point.lng) ** 2
      if (distance < best) {
        best = distance
        closest = suburb
      }
    }
    return closest
  }, [point])

  const duplicates = useMemo(() => {
    if (!point) return []
    return MAP_ITEMS.filter((item) => {
      const x = (item.lng - point.lng) * 88_000
      const y = (item.lat - point.lat) * 111_000
      return Math.hypot(x, y) < DUPLICATE_RADIUS_M
    })
  }, [point])

  const canContinue =
    step === 0 ? !!point : step === 1 ? description.trim().length > MIN_DESCRIPTION : true

  const submit = () => {
    const digits = String(Math.abs(Math.round((point?.lat ?? 0) * 1e4)) % 1e4).padStart(4, '0')
    setReference(`GM-${digits}`)
  }

  if (reference) {
    return (
      <ReportShell>
        <ReportSubmitted
          reference={reference}
          suburb={nearest?.name ?? 'your suburb'}
          onAnother={() => {
            setReference(null)
            setStep(0)
            setPoint(null)
            setDescription('')
          }}
        />
        <Footer />
      </ReportShell>
    )
  }

  return (
    <ReportShell>
      <section className="relative px-5 pb-6 pt-24 md:px-14 md:pt-28">
        <span
          aria-hidden="true"
          className="breathe pointer-events-none absolute inset-x-0 top-6 -z-0 mx-auto h-[440px] max-w-[900px]"
          style={{
            background:
              'radial-gradient(closest-side, rgba(62,154,99,.15) 0%, rgba(62,154,99,.05) 48%, transparent 78%)',
          }}
        />

        <div className="relative mx-auto max-w-[1080px]">
          <p className="label">Report a location</p>
          <h1 className="mt-4 max-w-[19ch] text-4xl font-semibold leading-[1.06] tracking-[-0.042em] md:text-[56px]">
            Tell us where a tree <span className="hl">belongs</span>.
          </h1>
          <p className="mt-5 max-w-[58ch] text-[15.5px] leading-relaxed text-[var(--ink-2)]">
            Three steps, about two minutes. Your report goes onto the same map your neighbours and
            your council read.
          </p>

          <ol className="mt-10 flex flex-wrap items-center gap-x-3 gap-y-3">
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

      <section className="relative px-5 pb-20 md:px-14">
        <div className="mx-auto max-w-[1080px]">
          {step === 0 && (
            <StepLocation
              point={point}
              setPoint={setPoint}
              suburb={nearest?.name}
              duplicates={duplicates}
            />
          )}
          {step === 1 && (
            <StepDescribe
              reason={reason}
              setReason={setReason}
              description={description}
              setDescription={setDescription}
            />
          )}
          {step === 2 && point && (
            <StepReview
              suburb={nearest?.name ?? ''}
              point={point}
              reason={reason}
              description={description}
              contact={contact}
              setContact={setContact}
            />
          )}

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => setStep((current) => Math.max(0, current - 1))}
              disabled={step === 0}
              className="flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--card)] px-6 py-3 text-[15px] text-[var(--ink-2)] transition-colors enabled:hover:border-[var(--leaf-line)] enabled:hover:text-[var(--leaf)] disabled:opacity-35"
            >
              <ArrowLeft size={15} strokeWidth={1.75} />
              Back
            </button>

            <div className="flex items-center gap-4">
              {!canContinue && (
                <p className="text-[12.5px] text-[var(--ink-3)]">
                  {step === 0
                    ? 'Choose a point on the map to continue.'
                    : 'Add a little more detail to continue.'}
                </p>
              )}
              <button
                type="button"
                onClick={() => (step === 2 ? submit() : setStep((current) => current + 1))}
                disabled={!canContinue}
                className="flex items-center gap-2.5 rounded-full bg-[var(--leaf)] px-7 py-3 text-[15px] font-medium text-[var(--on-leaf)] transition-transform enabled:hover:scale-[1.02] disabled:opacity-40"
              >
                {step === 2 ? 'Submit report' : 'Continue'}
                <ArrowRight size={15} strokeWidth={2} />
              </button>
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </ReportShell>
  )
}

function ReportShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-[100dvh] bg-[var(--paper)] text-[var(--ink)]">
      <NavBar active="Report" />
      {children}
    </div>
  )
}
