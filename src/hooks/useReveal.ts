// Marks a section as seen once it scrolls into view, so CSS can animate it in.
// 当某个区块滚动进入视野时标记它，交给 CSS 播放入场动画。
import { useEffect, useRef, useState } from 'react'
import { prefersReducedMotion } from '@/utilities/motion'

export function useReveal() {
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
      { threshold: 0.18, rootMargin: '0px 0px -8% 0px' },
    )

    observer.observe(element)
    return () => observer.disconnect()
  }, [reduced])

  const shown = seen || reduced
  return { ref, shown, state: shown ? 'in' : 'out' } as const
}
