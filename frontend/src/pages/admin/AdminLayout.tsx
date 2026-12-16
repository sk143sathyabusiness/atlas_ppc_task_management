import { NavLink, Outlet } from 'react-router-dom'

const tab = 'rounded-lg px-3 py-1.5 text-sm font-medium transition'
const tabClass = ({ isActive }: { isActive: boolean }) =>
  isActive ? `${tab} bg-zinc-900 text-white` : `${tab} text-zinc-600 hover:bg-zinc-100`

export function AdminLayout() {
  return (
    <div>
      <nav className="mb-6 flex items-center gap-1 border-b border-zinc-200 pb-3">
        <NavLink to="/admin/users" className={tabClass}>Users</NavLink>
        <NavLink to="/admin/departments" className={tabClass}>Departments</NavLink>
        <NavLink to="/admin/calendar" className={tabClass}>Calendar</NavLink>
        <NavLink to="/admin/escalation" className={tabClass}>Escalation</NavLink>
      </nav>
      <Outlet />
    </div>
  )
}
