import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './authContextState'

export function ProtectedRoute() {
  const { session } = useAuth()
  const location = useLocation()

  if (!session) {
    return <Navigate replace state={{ from: location.pathname }} to="/login" />
  }
  return <Outlet />
}
