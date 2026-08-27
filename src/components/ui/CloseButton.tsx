import { X } from 'lucide-react'

export function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button
      type="button"
      onClick={onClose}
      aria-label="Close"
      className="-mr-1 grid h-7 w-7 shrink-0 place-items-center rounded-full text-[var(--ink-3)] transition-colors hover:bg-[var(--sunk)] hover:text-[var(--ink)]"
    >
      <X size={14} strokeWidth={2} />
    </button>
  )
}
