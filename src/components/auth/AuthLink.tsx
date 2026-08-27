import type { ReactNode } from 'react'

export function AuthLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className="font-medium text-[var(--leaf)] underline-offset-4 transition-colors hover:underline"
    >
      {children}
    </a>
  )
}
