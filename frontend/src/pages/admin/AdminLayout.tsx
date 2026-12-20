import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useMyPermissions } from '../../hooks/usePermissions'
import { useProfile } from '../../hooks/useProfile'
import { Icon } from '../../components/icons'
import { ADMIN_NAV, visibleItems } from '../../lib/navigation'
import { ROLE_LABELS, roleProfile } from '../../lib/roles'

// Rights management is for the manager roles only, never for plain members.
export const RIGHTS_MANAGER_ROLES = ['master_admin', 'admin', 'ppc', 'management']

export function AdminLayout() {
  const { has } = useMyPermissions()
  const { data: me } = useProfile()
  const location = useLocation()
  const role = roleProfile(me?.role)

  const canManageRights = has('permissions.manage') && RIGHTS_MANAGER_ROLES.includes(me?.role ?? '')
  const tabs = visibleItems(ADMIN_NAV, has).filter(
    (t) => t.to !== '/admin/rights' || canManageRights,
  )
  const current = tabs.find((t) => (t.end ? location.pathname === t.to : location.pathname.startsWith(t.to)))

  return (
    <div>
      {/* Admin context band */}
      <div className="animate-rise mb-5 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className={`flex flex-wrap items-center gap-3 bg-gradient-to-r px-4 py-3 text-white ${role.accent}`}>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/20 backdrop-blur-sm">
            <Icon name="shield" size={16} />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/70">Admin area</p>
            <p className="text-sm font-semibold leading-tight">{current?.label ?? 'Overview'}</p>
          </div>
          <span className="chip ml-auto bg-white/20 text-white backdrop-blur-sm">
            {ROLE_LABELS[me?.role ?? 'member']}
          </span>
        </div>

        <nav className="scroll-thin flex gap-1 overflow-x-auto p-2" aria-label="Admin sections">
          {tabs.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.end}
              className={({ isActive }) =>
                `flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition ${
                  isActive
                    ? 'bg-stone-900 text-white shadow-sm'
                    : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                }`
              }
            >
              <Icon name={t.icon} size={14} />
              {t.label}
            </NavLink>
          ))}
        </nav>
      </div>
      <Outlet />
    </div>
  )
}
