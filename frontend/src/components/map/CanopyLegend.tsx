// Red-to-green bar for the canopy heat map, labelled with the same stops the image uses.
import { CANOPY_STOPS } from '@/library/map/canopyLayers'

const MAX = CANOPY_STOPS[CANOPY_STOPS.length - 1][0]
const GRADIENT = `linear-gradient(90deg, ${CANOPY_STOPS.map(
  ([value, colour]) => `${colour} ${(value / MAX) * 100}%`,
).join(', ')})`

export function CanopyLegend({ className = '' }: { className?: string }) {
  return (
    <div className={className}>
      <p className="label">Tree canopy</p>
      <div className="mt-2 h-3 rounded-full opacity-60" style={{ backgroundImage: GRADIENT }} />
      <div className="mt-1 flex justify-between text-[11.5px] text-[var(--ink-3)]">
        {CANOPY_STOPS.map(([value], index) => (
          <span key={value}>
            {value}%{index === CANOPY_STOPS.length - 1 ? '+' : ''}
          </span>
        ))}
      </div>
    </div>
  )
}
