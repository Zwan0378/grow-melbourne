// A small info button that shows or hides long explanatory text.
// 一个小的信息按钮，用来展开或收起较长的说明文字。
import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import { Info } from 'lucide-react'

interface InfoNoteProps {
  label: string
  children: ReactNode
}

export function InfoNote({ label, children }: InfoNoteProps) {
  const [open, setOpen] = useState(false)
  const panelId = useId()

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={label}
        title={label}
        className={`relative grid h-[26px] w-[26px] place-items-center rounded-full border transition-colors before:absolute before:-inset-2 before:content-[''] ${
          open
            ? 'border-[var(--leaf-line)] bg-[var(--leaf-soft)] text-[var(--leaf)]'
            : 'border-[var(--line)] text-[var(--ink-3)] hover:border-[var(--leaf-line)] hover:text-[var(--leaf)]'
        }`}
      >
        <Info size={14} strokeWidth={2} />
      </button>

      {open && (
        <div id={panelId} className="fade-up mt-5 border-t border-[var(--line)] pt-5">
          <p className="label mb-2.5">{label}</p>
          <div className="space-y-2">{children}</div>
        </div>
      )}
    </>
  )
}
