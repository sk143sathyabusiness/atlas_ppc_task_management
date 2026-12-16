import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useProfile } from '../hooks/useProfile'
import { PendingApproval } from './PendingApproval'

export function RequireAuth() {
  const { session, loading } = useAuth()
  const { data: profile, isLoading } = useProfile()

  if (loading) {
    return (
      <div className="min-h-[100dvh] grid place-items-center bg-stone-50">
        <div className="h-6 w-40 animate-pulse rounded bg-stone-200" />
      </div>
    )
  }
  if (!session) return <Navigate to="/login" replace />
  if (isLoading) {
    return (
      <div className="min-h-[100dvh] grid place-items-center bg-stone-50">
        <div className="h-6 w-40 animate-pulse rounded bg-stone-200" />
      </div>
    )
  }
  if (profile && profile.status !== 'approved') return <PendingApproval />
  return <Outlet />
}
