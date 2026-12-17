import { NavLink, Outlet } from 'react-router-dom'
import { useMyPermissions } from '../../hooks/usePermissions'

const tab = 'rounded-lg px-3 py-1.5 text-sm font-medium transition'
const tabClass = ({ isActive }: { isActive: boolean }) =>
  isActive ? `${tab} bg-stone-900 text-white` : `${tab} text-stone-600 hover:bg-stone-100 hover:text-stone-900`

export function AdminLayout() {
  const { has } = useMyPermissions()
  const tabs = [
    { to: '/admin', label: 'Overview', end: true },
    { to: '/admin/users', label: 'Users' },
    { to: '/admin/departments', label: 'Departments' },
    { to: '/admin/calendar', label: 'Calendar' },
    { to: '/admin/escalation', label: 'Escalation' },
    { to: '/admin/activity', label: 'Activity' },
    ...(has('logs.view') ? [{ to: '/admin/logs', label: 'Logs' }] : []),
    ...(has('permissions.manage') ? [{ to: '/admin/rights', label: 'Rights' }] : []),
    { to: '/admin/archive', label: 'Archive' },
  ]

  return (
    <div>
      <nav className="mb-6 flex flex-wrap items-center gap-1 border-b border-stone-200 pb-3">
        {tabs.map((t) => (
          <NavLink key={t.to} to={t.to} end={'end' in t ? t.end : undefined} className={tabClass}>
            {t.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  )
}
