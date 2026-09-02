// Full-screen navigation for small screens.
// 小屏幕下的全屏导航菜单。
import { useState } from 'react'
import type { MouseEvent } from 'react'

import type { NavLabel } from '@/components/layout/NavBar'
import { openHome } from '@/utilities/navigation'

interface Link {
  label: NavLabel
  href: string
}

interface MobileMenuProps {
  links: readonly Link[]
  active: NavLabel
  onSelect: () => void
}

const PULSE = 140

export function MobileMenu({ links, active, onSelect }: MobileMenuProps) {
  const [pressed, setPressed] = useState<NavLabel | null>(null)

  const handleClick = (event: MouseEvent<HTMLAnchorElement>, link: Link) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    setPressed(link.label)

    window.setTimeout(() => {
      if (link.href === '#/') return openHome()
      window.location.hash = link.href
      onSelect()
    }, PULSE)
  }

  return (
    <div
      id="mobile-menu"
      className="veil-in fixed inset-0 -z-10 overflow-hidden bg-[var(--paper)] md:hidden"
    >
      <span
        aria-hidden="true"
        className="breathe pointer-events-none absolute -right-32 -top-40 h-[560px] w-[560px] rounded-full"
        style={{ background: 'radial-gradient(closest-side, var(--sun), transparent 72%)' }}
      />
      <nav className="relative flex h-full flex-col justify-center px-7 pb-[10vh] pt-16">
        {links.map((link, index) => (
          <a
            key={link.label}
            href={link.href}
            onClick={(event) => handleClick(event, link)}
            aria-current={link.label === active ? 'page' : undefined}
            className={`menu-item flex items-center justify-between border-b border-[var(--line)] py-5 text-[25px] font-semibold tracking-[-0.03em] ${
              link.label === active ? 'text-[var(--leaf)]' : 'text-[var(--ink)]'
            } ${pressed === link.label ? 'is-pressed' : ''}`}
            style={{ animationDelay: pressed === link.label ? '0s' : `${0.05 + index * 0.09}s` }}
          >
            {link.label}
            <span className="label">0{index + 1}</span>
          </a>
        ))}
      </nav>
    </div>
  )
}
