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
const MyPlantsPage = lazy(() =>
  import('@/pages/plant/MyPlantsPage').then((m) => ({ default: m.MyPlantsPage })),
)
const DataPage = lazy(() =>
  import('@/pages/data/DataPage').then((m) => ({ default: m.DataPage })),
)

export default function App() {
  const hash = useHashRoute()
  const parts = hash.split('/')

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

  if (hash.startsWith('#/plant/mine'))
    return (
      <Suspense fallback={<div className="h-[100dvh] bg-[var(--paper)]" />}>
        <MyPlantsPage />
      </Suspense>
    )

  if (hash.startsWith('#/plant'))
    return (
      <Suspense fallback={<div className="h-[100dvh] bg-[var(--paper)]" />}>
        <PlantPage />
      </Suspense>
    )

  // #/data/<suburb>/<note>: the notes behind the home page figures, worked through for that suburb
  if (hash.startsWith('#/data'))
    return (
      <Suspense fallback={<div className="h-[100dvh] bg-[var(--paper)]" />}>
        <DataPage suburbSlug={parts[2] || null} noteNumber={Number(parts[3]) || null} />
      </Suspense>
    )

  return <HomePage />
}
