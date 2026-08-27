import { useHashRoute } from '@/hooks/useHashRoute'
import { ForgotPasswordPage } from '@/pages/account/ForgotPasswordPage'
import { LoginPage } from '@/pages/account/LoginPage'
import { RegisterPage } from '@/pages/account/RegisterPage'
import { ExplorePage } from '@/pages/explore/ExplorePage'
import { HomePage } from '@/pages/home/HomePage'
import { ReportPage } from '@/pages/report/ReportPage'

export default function App() {
  const hash = useHashRoute()

  if (hash.startsWith('#/explore')) return <ExplorePage />
  if (hash.startsWith('#/report')) return <ReportPage />
  if (hash.startsWith('#/login')) return <LoginPage />
  if (hash.startsWith('#/forgot')) return <ForgotPasswordPage />
  if (hash.startsWith('#/register')) return <RegisterPage />
  return <HomePage />
}
