import { lazy, Suspense } from 'react'

import { useHashRoute } from '@/hooks/useHashRoute'
import { HomePage } from '@/pages/home/HomePage'

const ExplorePage = lazy(() =>
  import('@/pages/explore/ExplorePage').then((m) => ({ default: m.ExplorePage })),
)
const CouncilsPage = lazy(() =>
  import('@/pages/councils/CouncilsPage').then((m) => ({ default: m.CouncilsPage })),
)
const PlantPage = lazy(() =>
  import('@/pages/plant/PlantPage').then((m) => ({ default: m.PlantPage })),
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
        <CouncilsPage councilId={hash.split('/')[2] || null} fromPlant={hash.split('/')[3] === 'plant'} />
      </Suspense>
    )

  if (hash.startsWith('#/plant'))
    return (
      <Suspense fallback={<div className="h-[100dvh] bg-[var(--paper)]" />}>
        <PlantPage />
      </Suspense>
    )

  return <HomePage />
}
