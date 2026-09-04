// Routes on the URL hash. Explore and Report load only when opened.
import { lazy, Suspense } from 'react'

import { useHashRoute } from '@/hooks/useHashRoute'
import { HomePage } from '@/pages/home/HomePage'

const ExplorePage = lazy(() =>
  import('@/pages/explore/ExplorePage').then((m) => ({ default: m.ExplorePage })),
)
const ReportPage = lazy(() =>
  import('@/pages/report/ReportPage').then((m) => ({ default: m.ReportPage })),
)

export default function App() {
  const hash = useHashRoute()

  if (hash.startsWith('#/explore'))
    return (
      <Suspense fallback={<div className="h-[100dvh] bg-[var(--paper)]" />}>
        <ExplorePage />
      </Suspense>
    )

  if (hash.startsWith('#/report'))
    return (
      <Suspense fallback={<div className="min-h-[100dvh] bg-[var(--paper)]" />}>
        <ReportPage />
      </Suspense>
    )

  return <HomePage />
}
