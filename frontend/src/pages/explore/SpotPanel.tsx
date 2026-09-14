// Detail view for one location: its reports, its score, and where to send the petition.
import { useState } from 'react'
import { ArrowLeft, ArrowUpRight, Check, Download, Heart, Info, X } from 'lucide-react'

import { COUNCILS } from '@/data/councils'
import { scoreColour, scoreInk } from '@/library/map/mapSetup'
import type { Spot } from '@/types'

const PART_LABELS: Record<string, string> = {
  canopyGap: 'Canopy gap',
  heat: 'Heat',
  density: 'People nearby',
  disadvantage: 'Disadvantage',
  demand: 'Resident reports',
}

function when(value: string) {
  return new Date(value).toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

interface SpotPanelProps {
  spot: Spot
  supported: boolean
  supportFailed: boolean
  onBack: () => void
  onSupport: () => void
  onUnsupport: () => void
  onDownload: () => void
  // 'busy' while the PDF is being made, 'failed' when the last attempt did not finish.
  download: 'idle' | 'busy' | 'failed'
}

export function SpotPanel({
  spot,
  supported,
  supportFailed,
  onBack,
  onSupport,
  onUnsupport,
  onDownload,
  download,
}: SpotPanelProps) {
  const [showScore, setShowScore] = useState(false)
  const councilId = COUNCILS.find((council) => council.name === spot.council)!.id

  return (
    <>
      <div className="shrink-0 border-b border-[var(--line)] px-5 pb-4 pt-4 max-lg:pt-0">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 text-[13px] text-[var(--ink-3)] transition-colors hover:text-[var(--leaf)]"
        >
          <ArrowLeft size={14} strokeWidth={1.75} />
          All locations
        </button>

        <h1 className="mt-3 text-[19px] font-semibold leading-snug tracking-[-0.02em]">
          {spot.street ?? `${spot.lat.toFixed(5)}, ${spot.lng.toFixed(5)}`}
        </h1>
        <p className="mt-1 text-[13px] text-[var(--ink-3)]">
          {spot.suburb} · City of {spot.council}
        </p>

        <div className="mt-4 flex items-center gap-3">
          <span
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full font-tech text-[15px]"
            style={{ background: scoreColour(spot.score), color: scoreInk(spot.score) }}
          >
            {spot.score}
          </span>
          <p className="flex-1 text-[13px] text-[var(--ink-2)]">Priority score out of 100</p>
          <button
            type="button"
            onClick={() => setShowScore((value) => !value)}
            aria-expanded={showScore}
            aria-controls="score-breakdown"
            aria-label="How the score is built"
            title="How the score is built"
            className={`grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full border transition-colors ${
              showScore
                ? 'border-[var(--leaf-line)] bg-[var(--leaf-soft)] text-[var(--leaf)]'
                : 'border-[var(--line)] text-[var(--ink-3)] hover:border-[var(--leaf-line)] hover:text-[var(--leaf)]'
            }`}
          >
            <Info size={14} strokeWidth={2} />
          </button>
        </div>

        {showScore && (
          <div
            id="score-breakdown"
            className="fade-up mt-3 rounded-2xl border border-[var(--line)] bg-[var(--card)] px-4 py-4"
          >
            <p className="label">How the score is built</p>
            <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--ink-2)]">
              Five inputs, each ranked 0–100 against every Melbourne suburb, then weighted.
            </p>
            <ul className="mt-3 space-y-2.5">
              {Object.entries(spot.scoreParts).map(([key, value]) => (
                <li key={key} className="grid grid-cols-[108px_1fr_32px] items-center gap-3 text-[13px]">
                  <span className="text-[var(--ink-2)]">{PART_LABELS[key]}</span>
                  <span className="h-1.5 overflow-hidden rounded-full bg-[var(--sunk)]">
                    <span
                      className="block h-full rounded-full"
                      style={{
                        width: `${value ?? 0}%`,
                        background: value === null ? 'var(--neutral)' : 'var(--leaf)',
                      }}
                    />
                  </span>
                  <span className="text-right font-tech text-[12px] text-[var(--ink-3)]">
                    {value === null ? '—' : value}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-5 py-4">
        <p className="label">What residents said</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-[var(--sunk)] px-4 py-3.5">
            <p className="text-[28px] font-semibold leading-none tracking-[-0.03em]">{spot.reports}</p>
            <p className="mt-1.5 text-[13px] text-[var(--ink-2)]">
              {spot.reports === 1 ? 'report' : 'reports'}
            </p>
            <p className="mt-2 text-[12px] leading-snug text-[var(--ink-3)]">
              {spot.firstReportedAt === spot.lastReportedAt
                ? when(spot.firstReportedAt)
                : `${when(spot.firstReportedAt)} – ${when(spot.lastReportedAt)}`}
            </p>
          </div>
          <div className="rounded-2xl bg-[var(--sunk)] px-4 py-3.5">
            <p className="text-[28px] font-semibold leading-none tracking-[-0.03em]">{spot.supports}</p>
            <p className="mt-1.5 text-[13px] leading-snug text-[var(--ink-2)]">
              {spot.supports === 1 ? 'person' : 'people'} marked the same problem
            </p>
          </div>
        </div>

        <ul className="mt-6 space-y-2.5">
          {Object.entries(spot.reasons).map(([reason, count]) => (
            <li key={reason} className="flex items-center gap-3 text-[14.5px]">
              <span className="min-w-0 flex-1 truncate text-[var(--ink-2)]">{reason}</span>
              <span className="h-1.5 w-16 overflow-hidden rounded-full bg-[var(--sunk)]">
                <span
                  className="block h-full rounded-full bg-[var(--leaf)]"
                  style={{ width: `${(count / spot.reports) * 100}%` }}
                />
              </span>
              <span className="w-4 text-right font-tech text-[13px] text-[var(--ink-3)]">{count}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="shrink-0 space-y-2 border-t border-[var(--line)] px-5 py-4">
        <button
          type="button"
          onClick={onDownload}
          disabled={download === 'busy'}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-[var(--leaf)] px-5 py-3 text-[14.5px] font-medium text-[var(--on-leaf)] transition-transform enabled:hover:scale-[1.02] disabled:opacity-60"
        >
          <Download size={15} strokeWidth={2} />
          {download === 'busy' ? 'Preparing the PDF…' : 'Download the petition PDF'}
        </button>
        {download === 'failed' && (
          <p className="text-center text-[12.5px] text-[var(--heat)]">
            The map for the PDF did not load. Try again in a moment.
          </p>
        )}
        <a
          href={`#/councils/${councilId}`}
          className="flex h-[42px] w-full items-center justify-center gap-2 rounded-full border border-[var(--leaf-line)] bg-[var(--leaf-soft)] px-5 text-[14px] font-medium text-[var(--leaf)] transition-colors hover:bg-[rgba(42,112,71,.16)]"
        >
          Where to send PDF: City of {spot.council}
          <ArrowUpRight size={14} strokeWidth={2} />
        </a>
        {supported ? (
          <div className="flex w-full items-center gap-2">
            <div className="flex h-[42px] min-w-0 flex-1 items-center gap-2 rounded-full border border-[var(--leaf-line)] bg-[var(--leaf-soft)] px-5">
              <Check size={14} strokeWidth={2.5} className="shrink-0 text-[var(--leaf)]" />
              <span className="min-w-0 flex-1 truncate text-[13.5px] text-[var(--leaf)]">
                Counted. Thanks for backing this.
              </span>
            </div>
            <button
              type="button"
              onClick={onUnsupport}
              aria-label="Undo my support"
              title="Undo"
              className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-full border border-[rgba(217,45,32,.3)] bg-[var(--card)] text-[var(--heat)] transition-colors hover:border-[var(--heat)] hover:bg-[rgba(217,45,32,.1)]"
            >
              <X size={15} strokeWidth={2.5} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onSupport}
            className="flex h-[42px] w-full items-center justify-center gap-2 rounded-full border border-[rgba(217,45,32,.25)] bg-[rgba(217,45,32,.08)] px-5 text-[14px] font-medium text-[#b8322a] transition-colors hover:bg-[rgba(217,45,32,.14)]"
          >
            <Heart size={14} strokeWidth={2} />I have the same problem here
          </button>
        )}
        {supportFailed && (
          <p className="text-center text-[12.5px] text-[var(--heat)]">
            That did not reach the server. Try again in a moment.
          </p>
        )}
      </div>
    </>
  )
}
