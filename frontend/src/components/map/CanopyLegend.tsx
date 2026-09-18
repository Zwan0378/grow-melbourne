import { CANOPY_STOPS } from '@/library/map/canopyLayers'

const MAX = CANOPY_STOPS[CANOPY_STOPS.length - 1][0]
const GRADIENT = `linear-gradient(90deg, ${CANOPY_STOPS.map(
  ([value, colour]) => `${colour} ${(value / MAX) * 100}%`,
).join(', ')})`

const AREA_INK = 'var(--ink)'
const USE_INK = 'var(--leaf-bright)'

interface LandUseMark {
  name: string
  value: number
}

interface CanopyLegendProps {
  className?: string
  area?: number
  use?: LandUseMark
}

function at(value: number) {
  return (Math.min(Math.max(value, 0), MAX) / MAX) * 100
}

export function CanopyLegend({ className = '', area, use }: CanopyLegendProps) {
  const marked = area !== undefined

  return (
    <div className={className}>
      <p className="label">Tree canopy</p>

      {marked && (
        <div className="relative mt-2 h-[6px]">
          <Caret percent={at(area)} colour={AREA_INK} pointing="down" />
        </div>
      )}

      <div
        className={`h-[10px] rounded-full opacity-70 ${marked ? 'mt-1' : 'mt-2'}`}
        style={{ backgroundImage: GRADIENT }}
      />

      {use && (
        <div className="relative mt-1 h-[6px]">
          <Caret percent={at(use.value)} colour={USE_INK} pointing="up" />
        </div>
      )}

      <div className={`flex justify-between text-[11.5px] text-[var(--ink-3)] ${use ? 'mt-1' : 'mt-1.5'}`}>
        {CANOPY_STOPS.map(([stop], index) => (
          <span key={stop}>
            {stop}%{index === CANOPY_STOPS.length - 1 ? '+' : ''}
          </span>
        ))}
      </div>

      {marked && (
        <dl className="mt-3.5 space-y-2 border-t border-[var(--line)] pt-3">
          <Reading colour={AREA_INK} name="Everything within 200 m" value={area} />
          {use && <Reading colour={USE_INK} name={`${use.name} blocks only`} value={use.value} />}
        </dl>
      )}
    </div>
  )
}

function Caret({ percent, colour, pointing }: { percent: number; colour: string; pointing: 'up' | 'down' }) {
  const edge = `6px solid ${colour}`
  return (
    <span
      aria-hidden="true"
      className="absolute bottom-0 h-0 w-0 -translate-x-1/2 transition-[left] duration-500 ease-out"
      style={{
        left: `${percent}%`,
        borderLeft: '4.5px solid transparent',
        borderRight: '4.5px solid transparent',
        borderTop: pointing === 'down' ? edge : undefined,
        borderBottom: pointing === 'up' ? edge : undefined,
      }}
    />
  )
}

function Reading({ colour, name, value }: { colour: string; name: string; value: number }) {
  return (
    <div className="flex items-baseline gap-2.5">
      <span aria-hidden="true" className="h-[7px] w-[7px] shrink-0 rounded-full" style={{ background: colour }} />
      <dt className="min-w-0 flex-1 truncate text-[12.5px] text-[var(--ink-2)]">{name}</dt>
      <dd className="shrink-0 font-tech text-[13px] text-[var(--ink)]">{value}%</dd>
    </div>
  )
}
