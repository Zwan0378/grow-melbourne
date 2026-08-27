import type { ReactNode } from 'react'

export function AuthFooterNote({ children }: { children: ReactNode }) {
  return (
    <div className="mt-8 border-t border-[var(--line)] pt-6 text-center">
      <p className="text-[14.5px] text-[var(--ink-2)]">{children}</p>
    </div>
  )
}
