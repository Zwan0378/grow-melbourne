import { useRef, useState, type CSSProperties } from 'react'

const EDGE = 24

// lifts a pinned card when something inside it opens and pushes its bottom off the screen
export function useLift() {
  const ref = useRef<HTMLDivElement>(null)
  const [lift, setLift] = useState(0)

  const onToggle = (open: boolean) => {
    if (!open) return setLift(0)
    // measure once the opened content is on the page
    requestAnimationFrame(() => {
      const rect = ref.current!.getBoundingClientRect()
      const overflow = rect.bottom - window.innerHeight + EDGE
      setLift(Math.max(0, Math.min(overflow, rect.top - EDGE)))
    })
  }

  const style: CSSProperties | undefined = lift ? { transform: `translateY(-${lift}px)` } : undefined

  return { ref, onToggle, style }
}
