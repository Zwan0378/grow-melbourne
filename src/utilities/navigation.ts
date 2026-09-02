// Returns to the home page and reloads it so the intro animation plays again.
// 返回首页并重新加载，让开场动画重新播放。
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
