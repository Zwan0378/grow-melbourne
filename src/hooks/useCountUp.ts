// Counts a number up from zero once its section is visible.
// 区块可见后，让数字从 0 滚动到目标值。
import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '@/utilities/motion'

const DURATION = 1100

export function useCountUp(target: number, active: boolean): string {
  const [value, setValue] = useState(0)
  const frame = useRef(0)
  const reduced = prefersReducedMotion()

  useEffect(() => {
    if (!active || reduced) return

    const start = performance.now()
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / DURATION)
      setValue(target * (1 - Math.pow(1 - progress, 3)))
      if (progress < 1) frame.current = requestAnimationFrame(step)
    }

    frame.current = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame.current)
  }, [target, active, reduced])

  return (reduced ? target : value).toFixed(1)
}
