import { useEffect, useState } from 'react'

import { parseLinks } from '@/library/planted'
import type { Planted } from '@/library/planted'

export function usePlantLink(add: (records: Planted[]) => Promise<boolean>) {
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let live = true
    const importAddress = async () => {
      const hash = location.hash
      const found = parseLinks(hash)
      if (!found.length) return
      const saved = await add(found)
      // Keep failed imports for retry; do not consume a newer link while saving.
      if (saved && live && location.hash === hash) {
        history.replaceState(null, '', `${location.pathname}${location.search}#/plant`)
      }
    }
    void importAddress()
    window.addEventListener('hashchange', importAddress)
    window.addEventListener('focus', importAddress)
    return () => {
      live = false
      window.removeEventListener('hashchange', importAddress)
      window.removeEventListener('focus', importAddress)
    }
  }, [add, attempt])
  return () => setAttempt((value) => value + 1)
}
