import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '@/utilities/motion'

export function useCountUp(target: number, active: boolean, decimals = 1, duration = 1100): string {
  const [value, setValue] = useState(0)
  const frame = useRef(0)
  const reduced = prefersReducedMotion()

  useEffect(() => {
    if (!active || reduced) return

    const start = performance.now()
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / duration)
      setValue(target * (1 - Math.pow(1 - progress, 3)))
      if (progress < 1) frame.current = requestAnimationFrame(step)
    }

    frame.current = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame.current)
  }, [target, active, duration, reduced])

  return (reduced ? target : value).toFixed(decimals)
}
