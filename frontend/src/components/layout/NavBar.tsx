// Top navigation. Shrinks to a pill on the home page once the reader scrolls.
import { useEffect, useState } from 'react'
import { Menu, X } from 'lucide-react'
import { Logo } from '@/components/layout/Logo'
import { MobileMenu } from '@/components/layout/MobileMenu'
import { goHome } from '@/library/goHome'

const LINKS = [
  { label: 'Home', href: '#/' },
  { label: 'Explore', href: '#/explore' },
  { label: 'Councils', href: '#/councils' },
] as const

export type NavLabel = (typeof LINKS)[number]['label']

const COMPACT_AFTER = 64

interface NavBarProps {
  active?: NavLabel
  collapsible?: boolean
}

export function NavBar({ active = 'Home', collapsible = false }: NavBarProps) {
  const [open, setOpen] = useState(false)
  const [compact, setCompact] = useState(false)
  const [pointerNear, setPointerNear] = useState(false)

  useEffect(() => {
    if (!collapsible) {
      setCompact(false)
      return
    }

    const onScroll = () => setCompact(window.scrollY > COMPACT_AFTER)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [collapsible])

  useEffect(() => {
    if (!open) return

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKeyDown)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const shrunk = compact && !open && !pointerNear

  return (
    <nav
      className={`fixed inset-x-0 top-0 flex justify-center px-4 py-4 sm:px-6 sm:py-5 ${
        open ? 'z-[1000]' : 'z-[850]'
      }`}
    >
      <div
        onPointerEnter={(event) => setPointerNear(event.pointerType === 'mouse')}
        onPointerLeave={() => setPointerNear(false)}
        // Only keyboard focus opens the pill. A mouse click also focuses, and must not close it mid-click.
        onFocus={(event) => {
          if (event.target.matches(':focus-visible')) setPointerNear(true)
        }}
        onBlur={() => setPointerNear(false)}
        className={`navbar-zone -m-[5px] flex w-full justify-center p-[5px] ${
          shrunk ? 'is-compact max-w-[302px] md:max-w-[238px]' : 'max-w-[1250px]'
        }`}
      >
        <div
          className={`navbar navbar-shell relative flex w-full items-center justify-between gap-4 overflow-hidden rounded-full border border-[var(--nav-pill-line)] bg-[var(--nav-pill)] backdrop-blur-md ${
            shrunk ? 'is-compact px-4 py-[14.75px]' : 'py-[14.75px] pl-5 pr-2.5'
          }`}
        >
          <a href="#/" onClick={goHome} className="flex shrink-0 items-center gap-2.5">
            <Logo />
            <span className="font-display whitespace-nowrap text-[19px] text-[var(--nav-fg)]">
              Grow Melbourne
            </span>
          </a>

          <div
            className={`nav-links absolute inset-y-0 right-[10px] hidden items-center gap-1 md:flex ${
              shrunk ? 'is-hidden' : ''
            }`}
          >
            {LINKS.map((link) => (
              <a
                key={link.label}
                href={link.href}
                onClick={link.href === '#/' ? goHome : undefined}
                aria-current={link.label === active ? 'page' : undefined}
                className={`nav-link whitespace-nowrap rounded-full px-5 py-1.5 text-[14px] font-medium ${
                  link.label === active ? 'is-current' : ''
                }`}
              >
                {link.label}
              </a>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[var(--nav-fg)] transition-colors hover:bg-[var(--nav-hover)] md:hidden"
          >
            {open ? <X size={20} strokeWidth={1.75} /> : <Menu size={20} strokeWidth={1.75} />}
          </button>
        </div>
      </div>

      {open && <MobileMenu links={LINKS} active={active} onSelect={() => setOpen(false)} />}
    </nav>
  )
}
