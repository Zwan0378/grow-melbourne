// Detail view for one location: its reports, the open data, and the score breakdown.
import { ArrowLeft, ArrowUpRight, Check, Download, Heart, X } from 'lucide-react'

import { COUNCILS } from '@/data/councils'
import { scoreColour, scoreInk } from '@/library/map'
import type { Spot } from '@/types'

const WEIGHTS: Record<string, { label: string; weight: number }> = {
  canopyGap: { label: 'Canopy gap', weight: 0.3 },
  heat: { label: 'Heat', weight: 0.25 },
  density: { label: 'People nearby', weight: 0.15 },
  disadvantage: { label: 'Disadvantage', weight: 0.2 },
  demand: { label: 'Resident reports', weight: 0.1 },
}

function when(value: string) {
  return new Date(value).toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

interface SpotDetailPanelProps {
  spot: Spot
  supported: boolean
  supportFailed: boolean
  onBack: () => void
  onSupport: () => void
  onUnsupport: () => void
  onDownload: () => void
}

export function SpotDetailPanel({
  spot,
  supported,
  supportFailed,
  onBack,
  onSupport,
  onUnsupport,
  onDownload,
}: SpotDetailPanelProps) {
  const { context } = spot
  const gap = Math.round((context.councilTarget - context.canopy) * 10) / 10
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
          <p className="text-[12.5px] leading-relaxed text-[var(--ink-2)]">
            Priority score out of 100, from the canopy gap, heat, and how many residents reported
            this place.
          </p>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-5 py-4">
        <p className="label">What residents said</p>
        <p className="mt-2 text-[14px] leading-relaxed text-[var(--ink)]">
          {spot.reports} {spot.reports === 1 ? 'report' : 'reports'} between {when(spot.firstReportedAt)}{' '}
          and {when(spot.lastReportedAt)}, and {spot.supports} people marked the same problem.
        </p>

        <ul className="mt-3 space-y-1.5">
          {Object.entries(spot.reasons).map(([reason, count]) => (
            <li key={reason} className="flex items-center gap-3 text-[13px]">
              <span className="min-w-0 flex-1 truncate text-[var(--ink-2)]">{reason}</span>
              <span className="h-1.5 w-16 overflow-hidden rounded-full bg-[var(--sunk)]">
                <span
                  className="block h-full rounded-full bg-[var(--leaf)]"
                  style={{ width: `${(count / spot.reports) * 100}%` }}
                />
              </span>
              <span className="w-4 text-right font-tech text-[12px] text-[var(--ink-3)]">{count}</span>
            </li>
          ))}
        </ul>


        <p className="label mt-7">What the data shows</p>
        <dl className="mt-2 divide-y divide-[var(--line)]">
          <Row
            term="Tree canopy"
            value={`${context.canopy}%`}
            meta={`${gap} points below the ${context.councilTarget}% target for ${context.targetYear}`}
          />
          <Row
            term="Heat"
            value={`${context.uhiVsMedian > 0 ? '+' : '−'}${Math.abs(context.uhiVsMedian).toFixed(1)}°`}
            meta="against the median Melbourne suburb"
          />
          <Row
            term="Trees over 15 m"
            value={`${context.tall15mPlus}%`}
            meta="the trees tall enough to shade a street"
          />
          <Row
            term="People per km²"
            value={
              context.populationDensity === null
                ? 'no figure'
                : context.populationDensity.toLocaleString()
            }
            meta="ABS Census 2021, usual resident population"
            muted={context.populationDensity === null}
          />
          <Row
            term="Disadvantage"
            value={
              context.seifaIrsdDecile === null ? 'no figure' : `decile ${context.seifaIrsdDecile}`
            }
            meta="ABS SEIFA 2021 IRSD, 1 = most disadvantaged"
            muted={context.seifaIrsdDecile === null}
          />
        </dl>

        <p className="label mt-7">How the score is built</p>
        <ul className="mt-2 space-y-2">
          {Object.entries(spot.scoreParts).map(([key, value]) => (
            <li key={key} className="flex items-center gap-3 text-[13px]">
              <span className="w-[104px] shrink-0 text-[var(--ink-2)]">{WEIGHTS[key].label}</span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--sunk)]">
                <span
                  className="block h-full rounded-full"
                  style={{
                    width: `${value ?? 0}%`,
                    background: value === null ? 'var(--neutral)' : 'var(--leaf)',
                  }}
                />
              </span>
              <span className="w-11 text-right font-tech text-[12px] text-[var(--ink-3)]">
                {value === null ? '—' : value}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="shrink-0 space-y-2 border-t border-[var(--line)] px-5 py-4">
        <button
          type="button"
          onClick={onDownload}
          className="flex w-full items-center justify-center gap-2 rounded-full bg-[var(--leaf)] px-5 py-3 text-[14.5px] font-medium text-[var(--on-leaf)] transition-transform hover:scale-[1.02]"
        >
          <Download size={15} strokeWidth={2} />
          Download the petition PDF
        </button>
        <a
          href={`#/councils/${councilId}`}
          className="flex h-[42px] w-full items-center justify-center gap-2 rounded-full border border-[var(--line)] px-5 text-[14px] text-[var(--ink-2)] transition-colors hover:border-[var(--leaf-line)] hover:text-[var(--leaf)]"
        >
          Where to send it: City of {spot.council}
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
            className="flex h-[42px] w-full items-center justify-center gap-2 rounded-full border border-[var(--line)] px-5 text-[14px] text-[var(--ink-2)] transition-colors hover:border-[var(--leaf-line)] hover:text-[var(--leaf)]"
          >
            <Heart size={14} strokeWidth={1.75} />I have the same problem here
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

interface RowProps {
  term: string
  value: string
  meta: string
  muted?: boolean
}

function Row({ term, value, meta, muted }: RowProps) {
  return (
    <div className="grid grid-cols-[92px_1fr] gap-3 py-2.5">
      <dt className="text-[13px] text-[var(--ink-3)]">{term}</dt>
      <dd>
        <span
          className={`text-[14px] font-medium ${muted ? 'text-[var(--ink-3)]' : 'text-[var(--ink)]'}`}
        >
          {value}
        </span>
        <span className="mt-0.5 block text-[11.5px] leading-relaxed text-[var(--ink-3)]">{meta}</span>
      </dd>
    </div>
  )
}
