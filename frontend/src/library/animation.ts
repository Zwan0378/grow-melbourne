import type { CSSProperties, MouseEvent } from 'react'

export type StyleWithVars = CSSProperties & Record<`--${string}`, string | number>

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function trackCardPointer(event: MouseEvent<HTMLElement>): void {
  const bounds = event.currentTarget.getBoundingClientRect()
  const x = event.clientX - bounds.left
  const y = event.clientY - bounds.top
  const style = event.currentTarget.style
  style.setProperty('--mx', `${x}px`)
  style.setProperty('--my', `${y}px`)
  style.setProperty('--rx', `${(x / bounds.width - 0.5) * 8}deg`)
  style.setProperty('--ry', `${(0.5 - y / bounds.height) * 6}deg`)
}

export type RGB = readonly [number, number, number]

export function makeRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}
