import { useCallback, useEffect, useState } from 'react'

import { CURRENT_KEY, PLANTED_KEY, changePlants, keyOf, load, loadCurrent, saveCurrent } from '@/library/planted'
import type { PlantChange, Planted } from '@/library/planted'

const READ_ERROR = 'Your saved plants could not be read. Allow browser storage, then retry. Existing data has not been replaced.'
const WRITE_ERROR = 'Your change could not be saved. Browser storage may be blocked or full. Free some space or allow storage, then try again.'
const CHANGED = 'gm-planted-change'

function readState() {
  try {
    return { records: load(), currentKey: loadCurrent(), error: '' }
  } catch {
    return { records: [] as Planted[], currentKey: null, error: READ_ERROR }
  }
}

export function usePlanted() {
  const [state, setState] = useState(readState)
  const { records, currentKey, error } = state
  const current = records.find((r) => keyOf(r) === currentKey) ?? records[records.length - 1] ?? null

  const refresh = useCallback(() => {
    const next = readState()
    setState((previous) => next.error ? { ...previous, error: next.error } : next)
  }, [])

  useEffect(() => {
    let live = true
    const sync = (event: StorageEvent) => {
      if (event.key === null || event.key === PLANTED_KEY || event.key === CURRENT_KEY) refresh()
    }
    window.addEventListener('storage', sync)
    window.addEventListener(CHANGED, refresh)
    window.addEventListener('focus', refresh)
    void Promise.resolve().then(() => { if (live) refresh() })
    return () => {
      live = false
      window.removeEventListener('storage', sync)
      window.removeEventListener(CHANGED, refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [refresh])

  // Selecting a plant only changes a preference, never the saved records.
  const select = useCallback((record: Planted | null) => {
    const key = record ? keyOf(record) : null
    try {
      saveCurrent(key)
      setState((previous) => ({ ...previous, currentKey: key }))
      window.dispatchEvent(new Event(CHANGED))
    } catch {
      setState((previous) => ({ ...previous, currentKey: key, error: 'This selection could not be remembered for your next visit.' }))
    }
  }, [])

  const change = useCallback(async (operation: PlantChange, selected?: Planted | null) => {
    try {
      const next = await changePlants(operation)
      setState((previous) => ({ ...previous, records: next, error: '' }))
      // The native storage event only reaches other documents. A save started
      // on the previous route must also refresh the page now open in this tab.
      window.dispatchEvent(new Event(CHANGED))
      if (selected !== undefined) select(selected)
      return true
    } catch (cause) {
      const detail = cause instanceof Error && cause.name === 'Error' ? cause.message : WRITE_ERROR
      setState((previous) => ({ ...previous, error: detail }))
      return false
    }
  }, [select])

  const add = useCallback((incoming: Planted[]) => change({ kind: 'add', records: incoming }, incoming[incoming.length - 1]), [change])
  const water = useCallback((record: Planted) => change({ kind: 'water', key: keyOf(record), at: Date.now() }), [change])
  const remove = useCallback((record: Planted) => change({ kind: 'remove', key: keyOf(record) }, null), [change])

  return { records, current, select, add, water, remove, error, refresh }
}
