import type { CSSProperties, RefObject } from 'react'

interface MapStackProps {
  green: boolean
  baseContainer: RefObject<HTMLDivElement | null>
  greenContainer: RefObject<HTMLDivElement | null>
}

export function MapStack({ green, baseContainer, greenContainer }: MapStackProps) {
  return (
    <>
      <div ref={baseContainer} inert={green} className="absolute inset-0 z-0" />
      <div
        ref={greenContainer}
        inert={!green}
        style={{ '--map-bg': 'var(--map-bg-grey)' } as CSSProperties}
        className={`absolute inset-0 z-0 transition-opacity duration-500 ${green ? 'opacity-100' : 'opacity-0'}`}
      />
    </>
  )
}
