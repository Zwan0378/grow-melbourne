import type { MouseEvent } from 'react'

export function openHome() {
  history.scrollRestoration = 'manual'
  window.location.hash = '#/'
  window.location.reload()
}

export function goHome(event: MouseEvent<HTMLAnchorElement>) {
  if (event.metaKey || event.ctrlKey || event.shiftKey) return
  event.preventDefault()
  openHome()
}
