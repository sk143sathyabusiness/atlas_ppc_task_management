import { Link } from 'react-router-dom'
import { useDepartments } from '../../hooks/useDepartments'
import { useProfiles } from '../../hooks/useProfiles'
import { useTasks } from '../../hooks/useTasks'
import { useProfile } from '../../hooks/useProfile'
import { useMyPermissions } from '../../hooks/usePermissions'
import { Icon, type IconName } from '../../components/icons'
import { Avatar, PageHeader, ProgressBar, StatTile } from '../../components/ui'
import { initialsOf, ROLE_LABELS, ROLE_ORDER, roleProfile } from '../../lib/roles'
import { PpcFeedback } from '../../components/PpcFeedback'

export function OverviewPage() {
  const { data: tasks } = useTasks()
  const { data: departments } = useDepartments()
  const { data: profiles } = useProfiles()
  const { data: me } = useProfile()
  const { has } = useMyPermissions()

  const today = new Date().toISOString().slice(0, 10)
  const open = tasks?.filter((t) => t.status === 'pending' || t.status === 'in_progress').length ?? 0
  const inProgress = tasks?.filter((t) => t.status === 'in_progress').length ?? 0
  const completed = tasks?.filter((t) => t.status === 'completed').length ?? 0
  const late = tasks?.filter((t) => t.planned_end && t.planned_end < today && t.status !== 'completed' && t.status !== 'cancelled').length ?? 0
  const pendingUsers = profiles?.filter((p) => p.status === 'pending').length ?? 0

  const role = roleProfile(me?.role)
  const openTasks = tasks?.filter((t) => t.status === 'pending' || t.status === 'in_progress') ?? []
  const totalUnits = openTasks.reduce((s, t) => s + t.quantity, 0)
  const doneUnits = openTasks.reduce((s, t) => s + t.done, 0)
  const overall = totalUnits > 0 ? Math.round((doneUnits / totalUnits) * 100) : 0

  const quickLinks: { to: string; label: string; hint: string; icon: IconName }[] = [
    { to: '/admin/users', label: 'Approve people', hint: pendingUsers ? `${pendingUsers} waiting` : 'All clear', icon: 'users' },
    { to: '/admin/rights', label: 'Manage rights', hint: 'Grant individual access', icon: 'key' },
    { to: '/admin/departments', label: 'Departments', hint: `${departments?.length ?? 0} stages`, icon: 'building' },
    { to: '/admin/escalation', label: 'Escalation rules', hint: 'Automate the climb', icon: 'alert' },
    { to: '/admin/logs', label: 'Message logs', hint: 'Delivery and audit', icon: 'inbox' },
    { to: '/insights', label: 'Insights', hint: 'Forecast and load', icon: 'trending' },
  ]

  const team = (profiles ?? []).slice().sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role))

  return (
    <div className="space-y-6">
      <PageHeader
        icon="grid"
        eyebrow="Admin area"
        title="Overview"
        description={`One screen for the whole operation — signed in as ${ROLE_LABELS[me?.role ?? 'member']}.`}
        actions={
          <Link to="/" className="btn btn-ghost btn-sm">
            <Icon name="dashboard" size={13} /> Go to tasks
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Open tasks" value={open} hint="Pending and in progress" icon="layers" tone="brand" to="/" />
        <StatTile label="In progress" value={inProgress} hint="Being worked on" icon="activity" tone="sky" to="/" />
        <StatTile label="Late" value={late} hint={late ? 'Needs attention' : 'Nothing overdue'} icon="alert" tone="rose" to="/insights" />
        <StatTile label="Completed" value={completed} hint="Closed tasks" icon="checkCircle" tone="emerald" to="/admin/archive" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
        <section className="card animate-rise overflow-hidden">
          <div className="flex items-center gap-2 border-b border-stone-100 px-4 py-2.5">
            <Icon name="target" size={15} className="text-brand-600" />
            <h2 className="text-sm font-semibold text-stone-900">Open work progress</h2>
            <span className="ml-auto text-xs font-semibold tabular-nums text-stone-900">{overall}%</span>
          </div>
          <div className="p-4">
            <ProgressBar value={overall} tone={late > 0 ? 'brand' : 'emerald'} />
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-stone-50 py-2">
                <p className="text-lg font-semibold tabular-nums text-stone-900">{doneUnits.toLocaleString('en-IN')}</p>
                <p className="text-[10px] uppercase tracking-wide text-stone-500">units done</p>
              </div>
              <div className="rounded-lg bg-stone-50 py-2">
                <p className="text-lg font-semibold tabular-nums text-stone-900">{Math.max(0, totalUnits - doneUnits).toLocaleString('en-IN')}</p>
                <p className="text-[10px] uppercase tracking-wide text-stone-500">remaining</p>
              </div>
              <div className="rounded-lg bg-stone-50 py-2">
                <p className="text-lg font-semibold tabular-nums text-stone-900">{openTasks.length}</p>
                <p className="text-[10px] uppercase tracking-wide text-stone-500">open tasks</p>
              </div>
            </div>
            <div className="mt-3">
              <PpcFeedback
                state={late > 0 ? 'overdue' : open > 0 ? 'in-progress' : 'all-clear'}
                compact
                message={
                  late > 0
                    ? `${late} task${late === 1 ? '' : 's'} past the planned end. Check Insights for the recovery plan.`
                    : open > 0
                      ? `${open} open task${open === 1 ? '' : 's'} across ${departments?.length ?? 0} departments.`
                      : undefined
                }
              />
            </div>
          </div>
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-stone-900">Jump to</h2>
          <div className="grid gap-2">
            {quickLinks
              .filter((l) => {
                if (l.to === '/admin/rights') return has('permissions.manage')
                if (l.to === '/admin/users') return has('users.add') || has('users.approve')
                if (l.to === '/admin/departments') return has('departments.manage')
                if (l.to === '/admin/escalation') return has('escalation.manage')
                if (l.to === '/admin/logs') return has('logs.view')
                return true
              })
              .map((l) => (
                <Link key={l.to} to={l.to} className="card card-lift group flex items-center gap-3 p-3">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-stone-100 text-stone-600 transition group-hover:bg-stone-900 group-hover:text-white">
                    <Icon name={l.icon} size={15} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-stone-900">{l.label}</span>
                    <span className="block text-[11px] text-stone-500">{l.hint}</span>
                  </span>
                  <Icon name="chevronRight" size={14} className="text-stone-300 transition group-hover:translate-x-0.5 group-hover:text-stone-500" />
                </Link>
              ))}
          </div>
        </section>
      </div>

      <section>
        <div className="mb-2 flex items-end justify-between gap-2">
          <h2 className="text-sm font-semibold text-stone-900">Team</h2>
          <Link to="/admin/users" className="text-xs font-medium text-brand-700 hover:underline">Manage people</Link>
        </div>
        <div className="card divide-y divide-stone-100 overflow-hidden">
          {team.length === 0 && <p className="px-4 py-6 text-center text-sm text-stone-500">No users yet.</p>}
          {team.map((p) => (
            <div key={p.id} className="flex items-center gap-3 px-4 py-2.5">
              <Avatar initials={initialsOf(p.full_name, p.email)} seed={p.id} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-stone-900">{p.full_name ?? p.email}</p>
                <p className="truncate text-[11px] text-stone-500">{p.email}</p>
              </div>
              <span className={`chip shrink-0 ${roleProfile(p.role).chip}`}>{ROLE_LABELS[p.role]}</span>
              <span className={`chip shrink-0 ${p.status === 'approved' ? 'bg-emerald-100 text-emerald-800' : p.status === 'pending' ? 'bg-brand-100 text-brand-800' : 'bg-rose-100 text-rose-700'}`}>
                {p.status}
              </span>
            </div>
          ))}
        </div>
      </section>

      <p className="text-center text-[11px] text-stone-400">
        Your role: {role.tagline}. <Link to="/access" className="font-medium text-brand-700 hover:underline">See your responsibilities</Link>
      </p>
    </div>
  )
}
