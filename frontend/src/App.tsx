// Routes on the URL hash. Explore loads only when opened.
import { lazy, Suspense } from 'react'

import { useHashRoute } from '@/hooks/useHashRoute'
import { HomePage } from '@/pages/home/HomePage'

const ExplorePage = lazy(() =>
  import('@/pages/explore/ExplorePage').then((m) => ({ default: m.ExplorePage })),
)

export default function App() {
  const hash = useHashRoute()

  if (hash.startsWith('#/explore'))
    return (
      <Suspense fallback={<div className="h-[100dvh] bg-[var(--paper)]" />}>
        <ExplorePage reportOpen={hash.startsWith('#/explore/report')} />
      </Suspense>
    )

  return <HomePage />
}
