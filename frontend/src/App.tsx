// Routes on the URL hash. Explore and Councils load only when opened.
import { lazy, Suspense } from 'react'

import { useHashRoute } from '@/hooks/useHashRoute'
import { HomePage } from '@/pages/home/HomePage'

const ExplorePage = lazy(() =>
  import('@/pages/explore/ExplorePage').then((m) => ({ default: m.ExplorePage })),
)
const CouncilsPage = lazy(() =>
  import('@/pages/councils/CouncilsPage').then((m) => ({ default: m.CouncilsPage })),
)

export default function App() {
  const hash = useHashRoute()

  if (hash.startsWith('#/explore'))
    return (
      <Suspense fallback={<div className="h-[100dvh] bg-[var(--paper)]" />}>
        <ExplorePage green={hash.startsWith('#/explore/green')} reportOpen={hash.endsWith('/report')} />
      </Suspense>
    )

  if (hash.startsWith('#/councils'))
    return (
      <Suspense fallback={<div className="h-[100dvh] bg-[var(--paper)]" />}>
        <CouncilsPage councilId={hash.split('/')[2] || null} />
      </Suspense>
    )

  return <HomePage />
}
