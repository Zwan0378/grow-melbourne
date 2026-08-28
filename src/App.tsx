import { useHashRoute } from '@/hooks/useHashRoute'
import { ExplorePage } from '@/pages/explore/ExplorePage'
import { HomePage } from '@/pages/home/HomePage'
import { ReportPage } from '@/pages/report/ReportPage'

export default function App() {
  const hash = useHashRoute()

  if (hash.startsWith('#/explore')) return <ExplorePage />
  if (hash.startsWith('#/report')) return <ReportPage />
  return <HomePage />
}
