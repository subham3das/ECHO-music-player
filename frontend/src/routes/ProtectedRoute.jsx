import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { Loader } from '../components/ui'
import { ROUTES } from '../constants/routes'
import { useAuthStore } from '../store/authStore'

export function ProtectedRoute() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)
  const isInitializing = useAuthStore((state) => state.isInitializing)
  const location = useLocation()

  if (isInitializing) {
    return <Loader fullScreen size="lg" label="Restoring session..." />
  }

  if (!isAuthenticated) {
    return <Navigate to={ROUTES.LOGIN} replace state={{ from: location }} />
  }

  return <Outlet />
}
