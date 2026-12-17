import { NavLink, Outlet } from 'react-router-dom'

const tab = 'rounded-lg px-3 py-1.5 text-sm font-medium transition'
const tabClass = ({ isActive }: { isActive: boolean }) =>
  isActive ? `${tab} bg-stone-900 text-white` : `${tab} text-stone-600 hover:bg-stone-100 hover:text-stone-900`

const tabs = [
  { to: '/admin', label: 'Overview', end: true },
  { to: '/admin/users', label: 'Users' },
  { to: '/admin/departments', label: 'Departments' },
  { to: '/admin/calendar', label: 'Calendar' },
  { to: '/admin/escalation', label: 'Escalation' },
  { to: '/admin/activity', label: 'Activity' },
  { to: '/admin/logs', label: 'Logs' },
  { to: '/admin/archive', label: 'Archive' },
]

export function AdminLayout() {
  return (
    <div>
      <nav className="mb-6 flex flex-wrap items-center gap-1 border-b border-stone-200 pb-3">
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
