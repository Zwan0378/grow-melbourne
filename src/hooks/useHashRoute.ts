// The whole router. Tracks the URL hash and scrolls to the top on every change.
// 整个项目的路由。跟踪 URL hash，并在每次变化时滚回顶部。
import { useEffect, useState } from 'react'

export function useHashRoute(): string {
  const [hash, setHash] = useState(() => window.location.hash)

  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash)
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [hash])

  return hash
}
