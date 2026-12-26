import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useProfile } from '../hooks/useProfile'
import { PendingApproval } from './PendingApproval'

function GateSpinner() {
  return (
    <div className="grid min-h-[100dvh] place-items-center bg-paper">
      <div className="flex flex-col items-center gap-3" role="status" aria-live="polite" aria-busy="true">
        <span className="grid h-11 w-11 place-items-center rounded-2xl border border-stone-200 bg-white shadow-card">
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-stone-200 border-t-brand-500" />
        </span>
        <span className="skeleton h-2.5 w-28 rounded-full" />
        <span className="sr-only">Loading…</span>
      </div>
    </div>
  )
}

export function RequireAuth() {
  const { pathname } = useLocation()
  const { session, loading } = useAuth()
  const { data: profile, isLoading } = useProfile()

  if (loading) return <GateSpinner />
  if (!session) return <Navigate to="/login" state={{ from: pathname }} replace />
  if (isLoading) return <GateSpinner />
  if (profile && profile.status !== 'approved') return <PendingApproval />
  return <Outlet />
}
