import { Link } from 'react-router-dom'
import { useDepartments } from '../../hooks/useDepartments'
import { useProfiles } from '../../hooks/useProfiles'
import { useTasks } from '../../hooks/useTasks'
import { ROLE_LABELS } from '../../lib/roles'
import { PpcFeedback } from '../../components/PpcFeedback'

interface Stat {
  label: string
  value: number
  to: string
  accent: string
  dot: string
}

export function OverviewPage() {
  const { data: tasks } = useTasks()
  const { data: departments } = useDepartments()
  const { data: profiles } = useProfiles()

  const open = tasks?.filter((t) => t.status === 'pending' || t.status === 'in_progress').length ?? 0
  const inProgress = tasks?.filter((t) => t.status === 'in_progress').length ?? 0
  const completed = tasks?.filter((t) => t.status === 'completed').length ?? 0
  const late = tasks?.filter((t) => t.planned_end && t.planned_end < new Date().toISOString().slice(0, 10) && t.status !== 'completed' && t.status !== 'cancelled').length ?? 0
  const pendingUsers = profiles?.filter((p) => p.status === 'pending').length ?? 0

  const stats: Stat[] = [
    { label: 'Open tasks', value: open, to: '/', accent: 'from-brand-50 to-white border-brand-200', dot: 'bg-brand-500' },
    { label: 'In progress', value: inProgress, to: '/', accent: 'from-sky-50 to-white border-sky-200', dot: 'bg-sky-500' },
    { label: 'Late', value: late, to: '/insights', accent: 'from-red-50 to-white border-red-200', dot: 'bg-red-500' },
    { label: 'Completed', value: completed, to: '/admin/archive', accent: 'from-emerald-50 to-white border-emerald-200', dot: 'bg-emerald-500' },
    { label: 'Waiting approval', value: pendingUsers, to: '/admin/users', accent: 'from-violet-50 to-white border-violet-200', dot: 'bg-violet-500' },
    { label: 'Departments', value: departments?.length ?? 0, to: '/admin/departments', accent: 'from-stone-50 to-white border-stone-200', dot: 'bg-stone-500' },
  ]

  return (
    <div className="space-y-8">
      <div>
        <h1 className="mb-1 text-xl font-semibold tracking-tight">Admin overview</h1>
        <p className="text-sm text-stone-500">Live picture of the production floor.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((s, i) => (
          <Link
            key={s.label}
            to={s.to}
            className={`animate-rise animate-rise-${Math.min(i, 3)} rounded-lg border bg-gradient-to-br p-5 transition hover:-translate-y-0.5 hover:shadow-md ${s.accent}`}
          >
            <div className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${s.dot}`} />
              <span className="text-sm text-stone-600">{s.label}</span>
            </div>
            <p className="mt-2 text-3xl font-semibold tabular-nums text-stone-900">{s.value}</p>
          </Link>
        ))}
      </div>

      {late > 0 ? (
        <PpcFeedback state="overdue" compact message={`${late} task${late === 1 ? '' : 's'} past the planned end. Check Insights for the recovery plan.`} />
      ) : open > 0 ? (
        <PpcFeedback state="in-progress" compact message={`${open} open task${open === 1 ? '' : 's'} across ${departments?.length ?? 0} departments.`} />
      ) : (
        <PpcFeedback state="all-clear" compact />
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Team</h2>
        <div className="flex flex-wrap gap-2">
          {(profiles ?? []).map((p) => (
            <span key={p.id} className="inline-flex items-center gap-2 rounded-full border border-stone-200 bg-white px-3 py-1 text-xs text-stone-700">
              <span className="font-medium">{p.full_name ?? p.email}</span>
              <span className="text-stone-400">{ROLE_LABELS[p.role]}</span>
            </span>
          ))}
          {(profiles ?? []).length === 0 && <span className="text-sm text-stone-500">No users yet.</span>}
        </div>
      </section>
    </div>
  )
}
