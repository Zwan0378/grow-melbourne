// Two-way switch between the colour map and the canopy heat map, with a sliding pill.
interface MapModeToggleProps {
  green: boolean
  labels: [string, string]
  width?: number
  className?: string
  inert?: boolean
  onChange: (green: boolean) => void
}

const OPTION =
  'relative z-10 rounded-full py-2 text-center text-[13.5px] font-medium transition-colors duration-300'

export function MapModeToggle({ green, labels, width = 320, className = '', inert, onChange }: MapModeToggleProps) {
  const option = (active: boolean) =>
    `${OPTION} ${active ? 'text-[var(--on-leaf)]' : 'text-[var(--ink-2)] hover:text-[var(--leaf)]'}`

  return (
    <div
      role="group"
      aria-label="Map mode"
      inert={inert}
      className={`grid max-w-[calc(100vw-24px)] grid-cols-2 rounded-full border border-[var(--line)] p-1 shadow-[var(--shadow-pop)] ${className}`}
      style={{ width, background: 'rgba(255,253,248,0.97)' }}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-full bg-[var(--leaf)] transition-transform duration-300 ease-[var(--ease-out)]"
        style={{ transform: green ? 'translateX(100%)' : 'translateX(0)' }}
      />
      <button type="button" aria-pressed={!green} onClick={() => onChange(false)} className={option(!green)}>
        {labels[0]}
      </button>
      <button type="button" aria-pressed={green} onClick={() => onChange(true)} className={option(green)}>
        {labels[1]}
      </button>
    </div>
  )
}
