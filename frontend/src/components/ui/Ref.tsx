import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight } from 'lucide-react'

import { DataLink } from '@/components/ui/DataLink'
import { note } from '@/data/notes'
import { suburbKey } from '@/library/search/suburbSearch'
import type { Suburb } from '@/types'

// 90% of the drawn size, like the CSS (postcss.config.js)
const WIDTH = 288
const EDGE = 16

interface RefProps {
  n: number
  suburb: Suburb
}

// a numbered marker after a figure; opens a short note with a link to the full one
export function Ref({ n, suburb }: RefProps) {
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState({ top: 0, left: 0 })
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const item = note(n)
  const href = `#/data/${suburbKey(suburb.name)}/${n}`

  // place the note under the marker, or above it when the screen runs out
  useLayoutEffect(() => {
    if (!open) return
    const rect = buttonRef.current!.getBoundingClientRect()
    const width = Math.min(WIDTH, window.innerWidth - EDGE * 2)
    const height = panelRef.current!.offsetHeight
    const below = rect.bottom + 8 + height <= window.innerHeight - EDGE
    setAt({
      top: below ? rect.bottom + 8 : rect.top - 8 - height,
      left: Math.min(Math.max(EDGE, rect.left - 12), window.innerWidth - EDGE - width),
    })
  }, [open])

  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (!panelRef.current!.contains(target) && !buttonRef.current!.contains(target)) close()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    window.addEventListener('scroll', close, { passive: true })
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('scroll', close)
      window.removeEventListener('resize', close)
    }
  }, [open])

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`About this figure: ${item.title}`}
        className={`ref-mark ${open ? 'is-open' : ''}`}
      >
        [{n}]
      </button>

      {open &&
        createPortal(
          <div
            ref={panelRef}
            id={panelId}
            role="dialog"
            aria-label={item.title}
            className="fade-up fixed z-[950] rounded-[16px] border border-[var(--line)] bg-[var(--card)] px-4 py-3.5 shadow-[var(--shadow-pop)]"
            style={{ top: at.top, left: at.left, width: `min(${WIDTH}px, calc(100vw - ${EDGE * 2}px))` }}
          >
            <p className="label">
              {n}. {item.title}
            </p>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--ink-2)]">{item.short(suburb)}</p>
            <DataLink
              href={href}
              className="mt-2.5 inline-flex items-center gap-1 text-[13px] font-medium text-[var(--leaf)] hover:underline"
            >
              Source and method
              <ArrowRight size={13} strokeWidth={2} />
            </DataLink>
          </div>,
          document.body,
        )}
    </>
  )
}
