import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useProfile } from '../hooks/useProfile'
import { useTasks } from '../hooks/useTasks'
import { useDailyPopup } from '../hooks/useDailyPopup'
import { useRealtimeNotifications } from '../lib/realtimeNotifications'
import { supabase } from '../lib/supabase'
import { NotificationBell } from './NotificationBell'
import { DailyPopup } from './DailyPopup'

const baseLink = 'rounded-lg px-3 py-1.5 text-sm font-medium transition'

function navClass({ isActive }: { isActive: boolean }) {
  return isActive
    ? `${baseLink} bg-zinc-900 text-white`
    : `${baseLink} text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900`
}

const ADMIN_ROLES = ['master_admin', 'admin', 'ppc']

export function Layout() {
  const { data: profile } = useProfile()
  const { data: tasks } = useTasks()
  const incomplete = (tasks ?? []).filter((t) => t.status !== 'completed' && t.status !== 'cancelled')
  const popup = useDailyPopup(incomplete)
  useRealtimeNotifications()
  const navigate = useNavigate()

  return (
    <div className="min-h-[100dvh] bg-zinc-50 text-zinc-900">
      {popup.show && <DailyPopup tasks={popup.tasks} onAcknowledge={() => void popup.acknowledge()} />}
      <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4">
          <Link to="/" className="flex items-center gap-2">
            <img src="/atlas-logo.jpeg" alt="Atlas" className="h-8 w-8 rounded-lg object-cover ring-1 ring-zinc-200" />
            <span className="text-sm font-semibold tracking-tight">
              Atlas <span className="text-zinc-400">Tasks</span>
            </span>
          </Link>
          <nav className="flex items-center gap-1">
            <NavLink to="/" end className={navClass}>Dashboard</NavLink>
            <NavLink to="/insights" className={navClass}>Insights</NavLink>
            {profile && ADMIN_ROLES.includes(profile.role) && (
              <NavLink to="/admin/users" className={navClass}>Admin</NavLink>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <NotificationBell />
            <span className="hidden text-sm text-zinc-600 sm:block">{profile?.full_name ?? profile?.email}</span>
            <button
              type="button"
              onClick={async () => {
                await supabase.auth.signOut()
                navigate('/login')
              }}
              className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-700 transition hover:bg-zinc-100 active:scale-[0.98]"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  )
}
