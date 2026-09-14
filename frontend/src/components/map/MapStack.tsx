// The two map containers of a stack: the colour map, and the grey canopy map faded over it.
import type { RefObject } from 'react'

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
        className={`absolute inset-0 z-0 transition-opacity duration-500 ${green ? 'opacity-100' : 'opacity-0'}`}
      />
    </>
  )
}
