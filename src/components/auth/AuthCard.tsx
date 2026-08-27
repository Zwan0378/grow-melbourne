import type { ReactNode } from 'react'

export function AuthCard({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`card sheet-in rounded-[var(--r-lg)] border border-[var(--line)] bg-[var(--card)] px-8 py-10 sm:px-10 ${className}`}
    >
      {children}
    </div>
  )
}
