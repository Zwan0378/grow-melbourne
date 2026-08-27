import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '@/utilities/motion'

export function useReveal(threshold = 0.18) {
  const ref = useRef<HTMLElement>(null)
  const [seen, setSeen] = useState(false)
  const reduced = prefersReducedMotion()

  useEffect(() => {
    const element = ref.current
    if (!element || reduced) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setSeen(true)
          observer.disconnect()
        }
      },
      { threshold, rootMargin: '0px 0px -8% 0px' },
    )

    observer.observe(element)
    return () => observer.disconnect()
  }, [threshold, reduced])

  const shown = seen || reduced
  return { ref, shown, state: shown ? 'in' : 'out' } as const
}
