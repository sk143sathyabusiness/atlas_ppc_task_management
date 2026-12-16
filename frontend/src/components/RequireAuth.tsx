import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

export function RequireAuth() {
  const { session, loading } = useAuth()
  if (loading) {
    return (
      <div className="min-h-[100dvh] grid place-items-center bg-zinc-50">
        <div className="h-6 w-40 animate-pulse rounded bg-zinc-200" />
      </div>
    )
  }
  if (!session) return <Navigate to="/login" replace />
  return <Outlet />
}
