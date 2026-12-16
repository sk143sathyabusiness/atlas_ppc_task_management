import { NavLink, Outlet } from 'react-router-dom'

const tab = 'rounded-lg px-3 py-1.5 text-sm font-medium transition'
const tabClass = ({ isActive }: { isActive: boolean }) =>
  isActive ? `${tab} bg-zinc-900 text-white` : `${tab} text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900`

const tabs = [
  { to: '/admin', label: 'Overview', end: true },
  { to: '/admin/users', label: 'Users' },
  { to: '/admin/departments', label: 'Departments' },
  { to: '/admin/calendar', label: 'Calendar' },
  { to: '/admin/escalation', label: 'Escalation' },
  { to: '/admin/activity', label: 'Activity' },
  { to: '/admin/archive', label: 'Archive' },
]

export function AdminLayout() {
  return (
    <div>
      <nav className="mb-6 flex flex-wrap items-center gap-1 border-b border-zinc-200 pb-3">
        {tabs.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.end} className={tabClass}>
            {t.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  )
}
