import type { ReactNode } from 'react'

import { BrandMark } from '@/components/layout/BrandMark'

const DEFAULT_NOTE =
  'Prototype account pages for iteration 1. Nothing is sent anywhere, no account is created and no password is stored.'

export function AuthShell({ children, note = DEFAULT_NOTE }: { children: ReactNode; note?: string }) {
  return (
    <div className="relative min-h-[100dvh] overflow-hidden bg-[var(--paper)] text-[var(--ink)]">
      <span
        aria-hidden="true"
        className="breathe pointer-events-none absolute -right-40 -top-56 h-[760px] w-[760px] rounded-full"
        style={{ background: 'radial-gradient(closest-side, var(--sun), transparent 72%)' }}
      />
      <span
        aria-hidden="true"
        className="breathe pointer-events-none absolute -bottom-64 -left-40 h-[620px] w-[620px] rounded-full"
        style={{
          background:
            'radial-gradient(closest-side, rgba(62,154,99,.22) 0%, rgba(62,154,99,.07) 50%, transparent 78%)',
        }}
      />

      <header className="relative z-10 flex items-center justify-between px-5 py-5 sm:px-8">
        <a href="#/" className="flex items-center gap-2.5">
          <BrandMark />
          <span className="font-display text-[19px]">Grow Melbourne</span>
        </a>
        <a
          href="#/"
          className="rounded-full border border-[var(--line)] bg-[var(--card)] px-5 py-2.5 text-[14px] text-[var(--ink-2)] transition-colors hover:border-[var(--leaf-line)] hover:text-[var(--leaf)]"
        >
          Back to the site
        </a>
      </header>

      <main className="relative z-10 flex min-h-[calc(100dvh-84px)] items-center justify-center px-5 pb-16">
        <div className="w-full max-w-[460px]">
          {children}
          <p className="mx-auto mt-6 max-w-[44ch] text-center text-[12px] leading-relaxed text-[var(--ink-3)]">
            {note}
          </p>
        </div>
      </main>
    </div>
  )
}
