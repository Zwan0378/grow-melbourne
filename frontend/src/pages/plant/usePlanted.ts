import { useState } from 'react'

import { keyOf, load, loadCurrent, save, saveCurrent } from '@/library/planted'
import type { Planted } from '@/library/planted'

// the plants the reader has put in, shared by the garden and the My plants page through this browser's storage
export function usePlanted() {
  const [records, setRecords] = useState<Planted[]>(load)
  const [currentKey, setCurrentKey] = useState<string | null>(loadCurrent)
  const current = records.find((r) => keyOf(r) === currentKey) ?? records[records.length - 1] ?? null

  const keep = (next: Planted[], select: Planted | null) => {
    setRecords(next)
    save(next)
    setCurrentKey(select ? keyOf(select) : null)
    saveCurrent(select ? keyOf(select) : null)
  }

  return { records, current, keep }
}
