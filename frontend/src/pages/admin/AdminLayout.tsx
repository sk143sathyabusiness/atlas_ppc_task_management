import { NavLink, Outlet } from 'react-router-dom'
import { useMyPermissions } from '../../hooks/usePermissions'

const tab = 'rounded-lg px-3 py-1.5 text-sm font-medium transition'
const tabClass = ({ isActive }: { isActive: boolean }) =>
  isActive ? `${tab} bg-stone-900 text-white` : `${tab} text-stone-600 hover:bg-stone-100 hover:text-stone-900`

export function AdminLayout() {
  const { has } = useMyPermissions()
  const peopleRights = ['users.add', 'users.approve', 'users.role', 'users.department', 'users.remove'].some((c) => has(c))
  const tabs = [
    ...(has('admin.access') ? [
      { to: '/admin', label: 'Overview', end: true },
    ] : []),
    ...(peopleRights ? [{ to: '/admin/users', label: 'Users' }] : []),
    ...(has('departments.manage') ? [{ to: '/admin/departments', label: 'Departments' }] : []),
    ...(has('calendar.manage') ? [{ to: '/admin/calendar', label: 'Calendar' }] : []),
    ...(has('escalation.manage') ? [{ to: '/admin/escalation', label: 'Escalation' }] : []),
    ...(has('admin.access') ? [
      { to: '/admin/activity', label: 'Activity' },
    ] : []),
    ...(has('logs.view') ? [{ to: '/admin/logs', label: 'Logs' }] : []),
    ...(has('permissions.manage') ? [{ to: '/admin/rights', label: 'Rights' }] : []),
    ...(has('admin.access') ? [{ to: '/admin/archive', label: 'Archive' }] : []),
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
