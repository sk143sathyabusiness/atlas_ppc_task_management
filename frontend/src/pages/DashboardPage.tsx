import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { TaskForm } from '../components/TaskForm'
import { TaskTable } from '../components/TaskTable'
import { DepartmentStatus } from '../components/DepartmentStatus'
import { RecentDispatches } from '../components/RecentDispatches'
import { Icon } from '../components/icons'
import { Avatar, EmptyState, ProgressBar, StatTile, Tabs } from '../components/ui'
import { useDepartments } from '../hooks/useDepartments'
import { useMyPermissions } from '../hooks/usePermissions'
import { useProfile } from '../hooks/useProfile'
import { useTasks } from '../hooks/useTasks'
import { initialsOf, ROLE_LABELS, roleProfile } from '../lib/roles'
import type { TaskWithDepartment } from '../lib/types'

type Scope = 'all' | 'late' | 'week' | 'unstarted' | 'done'

const todayKey = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

function greeting() {
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }).format(new Date()),
  )
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

function isLate(t: TaskWithDepartment) {
  return !!t.planned_end && t.planned_end < todayKey() && t.status !== 'completed' && t.status !== 'cancelled'
}

function inNextWeek(t: TaskWithDepartment) {
  if (!t.planned_end || t.status === 'completed' || t.status === 'cancelled') return false
  const end = new Date(`${t.planned_end}T00:00:00`)
  const now = new Date()
  now.setHours(0, 0, 0, 0)
  const diff = (end.getTime() - now.getTime()) / 86_400_000
  return diff >= 0 && diff <= 7
}

export function DashboardPage() {
  const { has } = useMyPermissions()
  const { data: me } = useProfile()
  const { data: departments } = useDepartments()
  const [departmentId, setDepartmentId] = useState('')
  const [status, setStatus] = useState('')
  const [scope, setScope] = useState<Scope>('all')
  const [showPasswordHint, setShowPasswordHint] = useState(
    () => localStorage.getItem('atlas-password-hint-dismissed') !== '1',
  )
  const { data: tasks, isLoading, error } = useTasks({
    departmentId: departmentId || undefined,
    status: status || undefined,
  })

  const role = roleProfile(me?.role)
  const dept = departments?.find((d) => d.id === me?.department_id)

  const stats = useMemo(() => {
    const all = tasks ?? []
    const open = all.filter((t) => t.status === 'pending' || t.status === 'in_progress')
    return {
      open: open.length,
      inProgress: all.filter((t) => t.status === 'in_progress').length,
      late: all.filter(isLate).length,
      completed: all.filter((t) => t.status === 'completed').length,
      unitsDone: open.reduce((s, t) => s + t.done, 0),
      unitsTotal: open.reduce((s, t) => s + t.quantity, 0),
      dueSoon: open.filter(inNextWeek).length,
    }
  }, [tasks])

  const filtered = useMemo(() => {
    const all = tasks ?? []
    switch (scope) {
      case 'late':
        return all.filter(isLate)
      case 'week':
        return all.filter(inNextWeek)
      case 'unstarted':
        return all.filter((t) => t.done === 0 && (t.status === 'pending' || t.status === 'in_progress'))
      case 'done':
        return all.filter((t) => t.status === 'completed')
      default:
        return all
    }
  }, [tasks, scope])

  // The single most important task for this person, chosen by urgency.
  const focus = useMemo(() => {
    const open = (tasks ?? []).filter((t) => t.status === 'pending' || t.status === 'in_progress')
    return [...open].sort((a, b) => {
      const lateA = isLate(a) ? 0 : 1
      const lateB = isLate(b) ? 0 : 1
      if (lateA !== lateB) return lateA - lateB
      if (a.priority !== b.priority) return a.priority - b.priority
      return (a.planned_end ?? '9999').localeCompare(b.planned_end ?? '9999')
    })[0]
  }, [tasks])

  const overallPct = stats.unitsTotal > 0 ? Math.round((stats.unitsDone / stats.unitsTotal) * 100) : 0

  const tabs = [
    { id: 'all' as const, label: 'All tasks', count: tasks?.length ?? 0 },
    { id: 'late' as const, label: 'Late', count: stats.late },
    { id: 'week' as const, label: 'Due this week', count: stats.dueSoon },
    { id: 'unstarted' as const, label: 'Not started', count: tasks?.filter((t) => t.done === 0 && t.status !== 'completed' && t.status !== 'cancelled').length ?? 0 },
    { id: 'done' as const, label: 'Completed', count: stats.completed },
  ]

  return (
    <div className="space-y-6">
      {/* hero */}
      <section className={`animate-rise relative overflow-hidden rounded-2xl bg-gradient-to-br p-5 text-white shadow-lg sm:p-6 ${role.accent}`}>
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-15" aria-hidden="true" />
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-white/10 blur-2xl" aria-hidden="true" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/70">
              {greeting()}, {me?.full_name ? me.full_name.split(' ')[0] : 'there'} ·{' '}
              {new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long' })}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-[28px]">Production tasks</h1>
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-white/85">
              <span className="font-medium text-white">{role.tagline}.</span> {role.purpose.split('.')[0]}.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <span className="chip bg-white/20 text-white backdrop-blur-sm">
                <Icon name="shield" size={11} /> {ROLE_LABELS[me?.role ?? 'member']}
              </span>
              {dept && (
                <span className="chip bg-white/15 text-white backdrop-blur-sm">
                  <Icon name="building" size={11} /> {dept.name}
                </span>
              )}
              {stats.late > 0 && (
                <span className="chip bg-white text-rose-700">
                  <Icon name="alert" size={11} /> {stats.late} late
                </span>
              )}
            </div>
          </div>

          <div className="flex w-full max-w-[15rem] shrink-0 flex-col gap-2 rounded-xl bg-white/10 p-3 backdrop-blur-sm sm:w-auto">
            <div className="flex items-center justify-between gap-4 text-xs text-white/80">
              <span>Open work completed</span>
              <span className="font-semibold tabular-nums text-white">{overallPct}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/25">
              <div className="h-full rounded-full bg-white transition-[width] duration-700" style={{ width: `${overallPct}%` }} />
            </div>
            <div className="mt-0.5 grid grid-cols-2 gap-2 text-center">
              <div>
                <p className="text-lg font-semibold tabular-nums leading-none">{stats.unitsDone.toLocaleString('en-IN')}</p>
                <p className="text-[10px] uppercase tracking-wide text-white/65">units done</p>
              </div>
              <div>
                <p className="text-lg font-semibold tabular-nums leading-none">{Math.max(0, stats.unitsTotal - stats.unitsDone).toLocaleString('en-IN')}</p>
                <p className="text-[10px] uppercase tracking-wide text-white/65">remaining</p>
              </div>
            </div>
            <Link
              to="/access"
              className="mt-1 inline-flex items-center justify-center gap-1 rounded-lg bg-white/15 py-1.5 text-[11px] font-medium text-white transition hover:bg-white/25"
            >
              Your role & responsibilities <Icon name="arrowRight" size={11} />
            </Link>
          </div>
        </div>
      </section>

      {showPasswordHint && (
        <div className="animate-rise delay-1 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-brand-200 bg-brand-50/70 px-4 py-2.5 text-sm text-brand-900">
          <Icon name="lock" size={15} className="text-brand-700" />
          <span>You can change your password from your profile menu, top right.</span>
          <Link to="/account" className="font-medium underline decoration-brand-400 underline-offset-2">
            Open account
          </Link>
          <button
            type="button"
            onClick={() => {
              localStorage.setItem('atlas-password-hint-dismissed', '1')
              setShowPasswordHint(false)
            }}
            className="ml-auto rounded-lg p-1 text-brand-700 transition hover:bg-brand-100"
            aria-label="Dismiss password hint"
          >
            <Icon name="x" size={14} />
          </button>
        </div>
      )}

      {/* KPI row */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Open" value={stats.open} hint="Pending and in progress" icon="layers" tone="brand" delay={1} />
        <StatTile label="In progress" value={stats.inProgress} hint="Being worked on now" icon="activity" tone="sky" delay={2} />
        <StatTile label="Late" value={stats.late} hint={stats.late ? 'Past planned end' : 'Nothing overdue'} icon="alert" tone="rose" delay={3} />
        <StatTile label="Completed" value={stats.completed} hint="Closed on the floor" icon="checkCircle" tone="emerald" delay={4} />
      </div>

      {/* focus + create */}
      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <section className="card animate-rise delay-2 flex flex-col overflow-hidden">
          <div className="flex items-center gap-2 border-b border-stone-100 px-4 py-2.5">
            <Icon name="target" size={15} className="text-brand-600" />
            <h2 className="text-sm font-semibold text-stone-900">Focus next</h2>
            <span className="ml-auto text-[11px] text-stone-400">Most urgent open task</span>
          </div>
          {focus ? (
            <div className="flex flex-1 flex-col p-4">
              <div className="flex items-start gap-3">
                <span
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl text-sm font-bold tabular-nums ${
                    focus.priority <= 2 ? 'bg-rose-100 text-rose-700' : 'bg-brand-100 text-brand-800'
                  }`}
                >
                  {focus.priority}
                </span>
                <div className="min-w-0 flex-1">
                  <Link to={`/tasks/${focus.id}`} className="block truncate text-base font-semibold text-stone-900 hover:underline">
                    {focus.title}
                  </Link>
                  <p className="mt-0.5 text-xs text-stone-500">
                    {focus.departments?.name ?? 'No department'}
                    {focus.style_ref ? ` · ${focus.style_ref}` : ''}
                    {focus.planned_end ? ` · due ${focus.planned_end}` : ''}
                  </p>
                </div>
                {isLate(focus) && (
                  <span className="chip shrink-0 bg-rose-100 text-rose-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-rose-500" /> Late
                  </span>
                )}
              </div>
              <div className="mt-4">
                <div className="mb-1 flex items-baseline justify-between text-xs">
                  <span className="text-stone-500">Progress</span>
                  <span className="font-medium tabular-nums text-stone-700">
                    {focus.done.toLocaleString('en-IN')} / {focus.quantity.toLocaleString('en-IN')} units
                  </span>
                </div>
                <ProgressBar value={(focus.done / focus.quantity) * 100} tone={isLate(focus) ? 'rose' : 'brand'} />
              </div>
              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                <Link to={`/tasks/${focus.id}`} className="btn btn-primary btn-sm">
                  <Icon name="play" size={13} /> Open task
                </Link>
                <Link to="/insights" className="btn btn-ghost btn-sm">
                  <Icon name="trending" size={13} /> See risk
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
              <img src="/ppc-assets/all-clear.svg" alt="" width={120} height={104} className="h-24 w-auto" />
              <p className="mt-2 text-sm font-semibold text-stone-800">All caught up</p>
              <p className="mt-0.5 text-xs text-stone-500">No open tasks in this view.</p>
            </div>
          )}
        </section>

        <div className="space-y-4">
          {has('tasks.create') && <TaskForm />}
          {!has('tasks.create') && (
            <section className="card animate-rise delay-3 p-4">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-stone-900">
                <Icon name="sparkle" size={15} className="text-brand-600" /> What you can do
              </h2>
              <ul className="mt-2 space-y-1.5">
                {role.duties.slice(0, 3).map((d) => (
                  <li key={d.title} className="flex items-start gap-2 text-xs text-stone-600">
                    <Icon name="check" size={13} className="mt-0.5 shrink-0 text-emerald-600" />
                    <span><span className="font-medium text-stone-800">{d.title}.</span> {d.detail}</span>
                  </li>
                ))}
              </ul>
              <Link to="/access" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
                Full responsibilities <Icon name="arrowRight" size={11} />
              </Link>
            </section>
          )}
          {me && (
            <Link
              to="/people"
              className="card card-lift animate-rise delay-4 flex items-center gap-3 p-3.5"
            >
              <Avatar initials={initialsOf(me.full_name, me.email)} seed={me.id} size="md" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-stone-900">Your team</p>
                <p className="truncate text-xs text-stone-500">
                  {dept ? `${dept.name} · ` : ''}{ROLE_LABELS[me.role]}
                </p>
              </div>
              <Icon name="chevronRight" size={15} className="text-stone-300" />
            </Link>
          )}
        </div>
      </div>

      {/* department status */}
      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-stone-900">Department status</h2>
            <p className="mt-0.5 text-xs text-stone-500">Where the work sits right now, department by department.</p>
          </div>
          <Link to="/insights" className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
            Workload forecast <Icon name="arrowRight" size={11} />
          </Link>
        </div>
        <DepartmentStatus />
      </section>

      {has('admin.access') && <RecentDispatches />}

      {/* task list */}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold tracking-tight text-stone-900">Tasks</h2>
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="dept-filter">Filter by department</label>
            <select
              id="dept-filter"
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="field w-auto py-1.5 text-xs"
            >
              <option value="">All departments</option>
              {departments?.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            <label className="sr-only" htmlFor="status-filter">Filter by status</label>
            <select
              id="status-filter"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="field w-auto py-1.5 text-xs"
            >
              <option value="">All statuses</option>
              <option value="pending">Pending</option>
              <option value="in_progress">In progress</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        </div>

        <div className="mb-3">
          <Tabs tabs={tabs} value={scope} onChange={setScope} size="sm" />
        </div>

        {isLoading && <div className="skeleton h-40 rounded-xl" />}
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            Could not load tasks: {error.message}
          </div>
        )}
        {tasks && filtered.length === 0 && (
          <EmptyState
            icon={scope === 'late' ? 'checkCircle' : 'inbox'}
            title={scope === 'late' ? 'Nothing late' : 'No tasks in this view'}
            description={
              scope === 'late'
                ? 'Every open task is inside its planned window. Keep it that way.'
                : 'Change the filters, or create a task if your role allows it.'
            }
            art={scope === 'late' ? '/ppc-assets/all-clear.svg' : undefined}
          />
        )}
        {filtered.length > 0 && <TaskTable tasks={filtered} />}
      </section>
    </div>
  )
}
