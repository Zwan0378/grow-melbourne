import { Menu } from 'lucide-react'
import { BrandMark } from '@/components/layout/BrandMark'

const LINKS = [
  { label: 'Home', href: '#/' },
  { label: 'Explore', href: '#/explore' },
  { label: 'Report', href: '#/report' },
] as const

export type NavLabel = (typeof LINKS)[number]['label']

export function NavBar({ active = 'Home' }: { active?: NavLabel }) {
  return (
    <nav className="navbar fixed top-0 left-0 right-0 z-[100] flex items-center justify-between p-4 sm:px-6 sm:py-5">
      <a href="#/" className="flex items-center gap-2.5">
        <BrandMark />
        <span className="font-display text-[19px] text-[var(--nav-fg)]">Grow Melbourne</span>
      </a>

      <div className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-1 rounded-full border border-[var(--nav-pill-line)] bg-[var(--nav-pill)] p-1.5 backdrop-blur-md md:flex">
        {LINKS.map((link) => (
          <a
            key={link.label}
            href={link.href}
            className={`rounded-full px-5 py-1.5 text-[14px] font-medium transition-colors hover:bg-[var(--nav-hover)] hover:text-[var(--nav-fg)] ${
              link.label === active
                ? 'bg-[var(--nav-hover)] text-[var(--nav-fg)]'
                : 'text-[var(--nav-fg-dim)]'
            }`}
          >
            {link.label}
          </a>
        ))}
      </div>

      <a
        href="#/login"
        className="hidden rounded-full bg-[var(--nav-btn-bg)] px-6 py-2.5 text-[14px] font-medium text-[var(--nav-btn-fg)] transition-transform hover:scale-[1.03] md:block"
      >
        Sign in
      </a>

      <button className="-mr-1 p-2 text-[var(--nav-fg)] md:hidden" aria-label="Open menu">
        <Menu size={22} strokeWidth={1.75} />
      </button>
    </nav>
  )
}
