import { useEffect } from 'react'

export function useDarkNavInk(): void {
  useEffect(() => {
    const root = document.documentElement
    root.setAttribute('data-navink', 'dark')
    return () => root.removeAttribute('data-navink')
  }, [])
}
