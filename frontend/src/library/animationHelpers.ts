// Animation helpers, including the reduced-motion check used across the site.
import type { CSSProperties, MouseEvent } from 'react'

export type StyleWithVars = CSSProperties & Record<`--${string}`, string | number>

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function trackCardPointer(event: MouseEvent<HTMLElement>): void {
  const bounds = event.currentTarget.getBoundingClientRect()
  event.currentTarget.style.setProperty('--mx', `${event.clientX - bounds.left}px`)
  event.currentTarget.style.setProperty('--my', `${event.clientY - bounds.top}px`)
}

// Used by the two canvas animations. A seeded random keeps reloads identical.
export type RGB = readonly [number, number, number]

export function makeRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}
