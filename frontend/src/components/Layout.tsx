import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useProfile } from '../hooks/useProfile'
import { useAdminAreaAccess, usePeopleAccess } from '../hooks/usePermissions'
import { useTasks } from '../hooks/useTasks'
import { useDailyPopup } from '../hooks/useDailyPopup'
import { useRealtimeNotifications, useRealtimeTasks } from '../lib/realtimeNotifications'
import { supabase } from '../lib/supabase'
import { NotificationBell } from './NotificationBell'
import { DailyPopup } from './DailyPopup'

const baseLink = 'rounded-lg px-3 py-1.5 text-sm font-medium transition'

function navClass({ isActive }: { isActive: boolean }) {
  return isActive
    ? `${baseLink} bg-stone-900 text-white`
    : `${baseLink} text-stone-600 hover:bg-stone-100 hover:text-stone-900`
}

export function Layout() {
  const { data: profile } = useProfile()
  const { canEnterAdmin } = useAdminAreaAccess()
  const { canSeePeople } = usePeopleAccess()
  const { data: tasks } = useTasks()
  const incomplete = (tasks ?? []).filter((t) => t.status !== 'completed' && t.status !== 'cancelled')
  const popup = useDailyPopup(incomplete)
  useRealtimeNotifications()
  useRealtimeTasks()
  const navigate = useNavigate()

  return (
    <div className="min-h-[100dvh] bg-stone-50 text-stone-900">
      {popup.show && <DailyPopup tasks={popup.tasks} onAcknowledge={() => void popup.acknowledge()} />}
      <header className="sticky top-0 z-40 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4">
          <Link to="/" className="flex items-center gap-2">
            <img src="/atlas-logo.jpeg" alt="Atlas" className="h-8 w-8 rounded-lg object-cover ring-1 ring-stone-200" />
            <span className="text-sm font-semibold tracking-tight">
              Atlas <span className="text-stone-400">Tasks</span>
            </span>
          </Link>
          <nav className="flex items-center gap-1">
            <NavLink to="/" end className={navClass}>Dashboard</NavLink>
            <NavLink to="/insights" className={navClass}>Insights</NavLink>
            <NavLink to="/notifications" className={navClass}>Alerts</NavLink>
            {canSeePeople && !canEnterAdmin && (
              <NavLink to="/people" className={navClass}>People</NavLink>
            )}
            {canEnterAdmin && (
              <NavLink to="/admin/users" className={navClass}>Admin</NavLink>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <NotificationBell />
            <NavLink to="/account" className="hidden text-sm text-stone-600 hover:text-stone-900 sm:block">{profile?.full_name ?? profile?.email}</NavLink>
            <button
              type="button"
              onClick={async () => {
                await supabase.auth.signOut()
                navigate('/login')
              }}
              className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm text-stone-700 transition hover:bg-stone-100 active:scale-[0.98]"
            >
              Sign out
            </button>
          </div>
        </div>
        <div className="h-0.5 bg-gradient-to-r from-brand-500 via-brand-600 to-brand-800" />
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  )
}
