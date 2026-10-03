import type { MouseEvent, ReactNode } from 'react'

const DATA_TAB = 'grow-melbourne-data'

interface DataLinkProps {
  href: string
  className?: string
  children: ReactNode
}

// opens the data and methods page in its own tab, so the reader keeps their place here;
// later clicks reuse that tab and move it to the right note
export function DataLink({ href, className, children }: DataLinkProps) {
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault()
    window.open(href, DATA_TAB)?.focus()
  }

  return (
    <a href={href} target={DATA_TAB} onClick={open} className={className}>
      {children}
    </a>
  )
}
