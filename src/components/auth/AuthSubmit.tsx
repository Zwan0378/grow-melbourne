import type { ReactNode } from 'react'

export function AuthSubmit({ children }: { children: ReactNode }) {
  return (
    <button
      type="submit"
      className="flex w-full items-center justify-center gap-2.5 rounded-full bg-[var(--leaf)] px-6 py-3.5 text-[15.5px] font-medium text-[var(--on-leaf)] transition-transform hover:scale-[1.015] active:scale-[0.99]"
    >
      {children}
    </button>
  )
}
