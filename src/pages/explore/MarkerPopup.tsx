import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, CalendarDays, Clock, Heart, MapPin, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { CloseButton } from '@/components/ui/CloseButton'
import { STATUS_COLOUR } from '@/data/mapItems'
import type { MapItem } from '@/types'

interface MarkerPopupProps {
  marker: MapItem
  x: number
  y: number
  supported: boolean
  onSupport: () => void
  onRegister: () => void
  onClose: () => void
}

export function MarkerPopup({
  marker,
  x,
  y,
  supported,
  onSupport,
  onRegister,
  onClose,
}: MarkerPopupProps) {
  const cardRef = useRef<HTMLDivElement>(null)
  const [below, setBelow] = useState(false)
  const sheet = window.innerWidth < 1024

  const left = Math.min(Math.max(x, 182), window.innerWidth - 170 - 12)
  const full = marker.kind === 'event' && marker.taken >= marker.spots

  useLayoutEffect(() => {
    const height = cardRef.current?.offsetHeight ?? 0
    setBelow(y - 26 - height < 88)
  }, [y, marker.id])

  return (
    <div
      ref={cardRef}
      className={
        sheet
          ? 'sheet-in fixed inset-x-3 bottom-[80px] z-[600] max-h-[54vh] overflow-auto'
          : `${below ? 'pop-in' : 'pop-up'} absolute z-[600] w-[340px]`
      }
      style={sheet ? undefined : { left, top: below ? y + 26 : y - 26 }}
      role="dialog"
      aria-label={marker.title}
    >
      {!sheet && below && (
        <span
          aria-hidden="true"
          className="mx-auto block h-3 w-3 translate-y-1.5 rotate-45 border-l border-t border-[var(--line)] bg-[var(--card)]"
        />
      )}

      <div className="overflow-hidden rounded-[var(--r-md)] border border-[var(--line)] bg-[var(--card)] shadow-[var(--shadow-pop)]">
        {marker.kind === 'event' ? (
          <>
            <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-4">
              <span className="rounded-full bg-[var(--leaf-soft)] px-3 py-1 text-[11px] font-medium uppercase tracking-[.1em] text-[var(--leaf)]">
                Planting event
              </span>
              <CloseButton onClose={onClose} />
            </div>

            <div className="px-5 pb-5">
              <h2 className="text-[19px] font-semibold leading-[1.2] tracking-[-0.02em]">
                {marker.title}
              </h2>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--ink-3)]">
                {marker.street}
              </p>

              <dl className="mt-4 space-y-2.5 border-y border-[var(--line)] py-4">
                <DetailRow icon={CalendarDays} term="Date" value={marker.date} />
                <DetailRow icon={Clock} term="Time" value={marker.time} />
                <DetailRow
                  icon={Users}
                  term="Spots"
                  value={`${marker.taken} of ${marker.spots} taken`}
                />
                <DetailRow icon={MapPin} term="Organiser" value={marker.organiser} />
              </dl>

              <p className="mt-3.5 text-[12.5px] leading-relaxed text-[var(--ink-2)]">
                {marker.note}
              </p>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-[var(--ink-3)]">
                Species: {marker.species}
              </p>

              <button
                type="button"
                onClick={onRegister}
                className="mt-4 flex w-full items-center justify-center gap-2.5 rounded-full px-5 py-3 text-[15px] font-medium transition-transform hover:scale-[1.02] active:scale-[0.98]"
                style={{
                  background: full ? 'var(--neutral)' : 'var(--leaf)',
                  color: full ? 'var(--ink)' : 'var(--on-leaf)',
                }}
              >
                {full ? 'Join the waiting list' : 'Register to attend'}
                <ArrowUpRight size={14} strokeWidth={2} />
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-4">
              <span
                className="rounded-full px-3 py-1 text-[11px] font-medium uppercase tracking-[.1em]"
                style={{
                  background: `${STATUS_COLOUR[marker.status]}1A`,
                  color: STATUS_COLOUR[marker.status],
                }}
              >
                {marker.status}
              </span>
              <CloseButton onClose={onClose} />
            </div>

            <div className="px-5 pb-5">
              <h2 className="text-[19px] font-semibold leading-[1.2] tracking-[-0.02em]">
                {marker.title}
              </h2>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--ink-3)]">
                {marker.street}
              </p>
              <p className="mt-3 text-[13.5px] leading-relaxed text-[var(--ink-2)]">
                {marker.description}
              </p>

              <div className="mt-4 flex items-center justify-between border-t border-[var(--line)] pt-4">
                <span className="text-[12px] text-[var(--ink-3)]">Reported {marker.reported}</span>
                <span className="font-tech text-[13px] text-[var(--ink)]">
                  {marker.support + (supported ? 1 : 0)} supporting
                </span>
              </div>

              <button
                type="button"
                onClick={onSupport}
                disabled={supported}
                className={`mt-3.5 flex w-full items-center justify-center gap-2.5 rounded-full px-5 py-3 text-[15px] font-medium transition-transform ${
                  supported
                    ? 'bg-[var(--sunk)] text-[var(--ink-2)]'
                    : 'text-[var(--on-leaf)] hover:scale-[1.02] active:scale-[0.98]'
                }`}
                style={supported ? undefined : { background: 'var(--leaf)' }}
              >
                <Heart size={14} strokeWidth={2} fill={supported ? 'currentColor' : 'none'} />
                {supported ? 'You support this request' : 'Support this request'}
              </button>
            </div>
          </>
        )}
      </div>

      {!below && (
        <span
          aria-hidden="true"
          className="mx-auto block h-3 w-3 -translate-y-1.5 rotate-45 border-b border-r border-[var(--line)] bg-[var(--card)]"
        />
      )}
    </div>
  )
}

interface DetailRowProps {
  icon: LucideIcon
  term: string
  value: string
}

function DetailRow({ icon: Icon, term, value }: DetailRowProps) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon size={14} strokeWidth={1.75} className="mt-[3px] shrink-0 text-[var(--ink-3)]" />
      <dt className="sr-only">{term}</dt>
      <dd className="text-[13px] leading-snug text-[var(--ink-2)]">{value}</dd>
    </div>
  )
}
