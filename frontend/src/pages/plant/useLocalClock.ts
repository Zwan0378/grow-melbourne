import { useEffect, useState } from 'react'

// Refresh after midnight and on returning to a sleeping/backgrounded page.
export function useLocalClock() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    let timer = 0
    const update = () => {
      window.clearTimeout(timer)
      const time = Date.now()
      setNow(time)
      const midnight = new Date(time)
      midnight.setHours(24, 0, 0, 0)
      timer = window.setTimeout(update, midnight.getTime() - time + 10)
    }
    const visible = () => { if (document.visibilityState === 'visible') update() }
    update()
    window.addEventListener('focus', update)
    document.addEventListener('visibilitychange', visible)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', update)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [])
  return now
}
