// Small helpers for animation, including the reduced-motion check used across the site.
// 动画相关的小工具，包含全站使用的「减少动态效果」检测。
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
