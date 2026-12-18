import { useState } from 'react'
import { Link } from 'react-router-dom'
import { TaskForm } from '../components/TaskForm'
import { TaskTable } from '../components/TaskTable'
import { DepartmentStatus } from '../components/DepartmentStatus'
import { RecentDispatches } from '../components/RecentDispatches'
import { PpcFeedback } from '../components/PpcFeedback'
import { useDepartments } from '../hooks/useDepartments'
import { useMyPermissions } from '../hooks/usePermissions'
import { useTasks } from '../hooks/useTasks'
import { kpiVisual, ppcAssetUrl, type KpiState } from '../lib/ppcVisual'

export function DashboardPage() {
  const { has } = useMyPermissions()
  const { data: departments } = useDepartments()
  const [departmentId, setDepartmentId] = useState('')
  const [status, setStatus] = useState('')
  const [showPasswordHint, setShowPasswordHint] = useState(
    () => localStorage.getItem('atlas-password-hint-dismissed') !== '1',
  )
  const { data: tasks, isLoading, error } = useTasks({ departmentId: departmentId || undefined, status: status || undefined })

  const today = new Date().toISOString().slice(0, 10)
  const open = tasks?.filter((t) => t.status === 'pending' || t.status === 'in_progress').length ?? 0
  const inProgress = tasks?.filter((t) => t.status === 'in_progress').length ?? 0
  const late = tasks?.filter((t) => t.planned_end && t.planned_end < today && t.status !== 'completed' && t.status !== 'cancelled').length ?? 0
  const completed = tasks?.filter((t) => t.status === 'completed').length ?? 0

  const stats: { label: string; value: number; accent: string; dot: string; visual: KpiState }[] = [
    { label: 'Open', value: open, accent: 'from-brand-500 to-brand-700', dot: 'bg-white/70', visual: 'open' },
    { label: 'In progress', value: inProgress, accent: 'from-sky-500 to-blue-600', dot: 'bg-white/70', visual: 'in-progress' },
    { label: 'Late', value: late, accent: 'from-rose-500 to-red-600', dot: 'bg-white/70', visual: 'late' },
    { label: 'Completed', value: completed, accent: 'from-emerald-500 to-teal-600', dot: 'bg-white/70', visual: 'completed' },
  ]

  return (
    <div>
      <div className="animate-rise mb-4 overflow-hidden rounded-lg bg-gradient-to-r from-brand-500 via-brand-600 to-brand-800 p-5 text-white shadow-sm">
        <h1 className="text-xl font-semibold tracking-tight">Production tasks</h1>
        <p className="mt-0.5 text-sm text-white/85">Everything assigned across departments.</p>
      </div>

      {showPasswordHint && (
        <div className="animate-rise animate-rise-1 mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm text-brand-900">
          <span>Want to change your password? Click your profile name (top right) → Account.</span>
          <Link to="/account" className="font-medium underline">Open account</Link>
          <button
            type="button"
            onClick={() => {
              localStorage.setItem('atlas-password-hint-dismissed', '1')
              setShowPasswordHint(false)
            }}
            className="ml-auto rounded-lg px-2 py-0.5 text-brand-700 transition hover:bg-brand-100"
            aria-label="Dismiss password hint"
          >
            ×
          </button>
        </div>
      )}

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <select
          value={departmentId}
          onChange={(e) => setDepartmentId(e.target.value)}
          className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800"
        >
          <option value="">All departments</option>
          {departments?.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-800"
        >
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="in_progress">In progress</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s, i) => (
          <div
            key={s.label}
            className={`animate-rise animate-rise-${Math.min(i, 3)} flex items-center justify-between gap-2 rounded-lg bg-gradient-to-br p-4 text-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg ${s.accent}`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${s.dot}`} />
                <span className="text-sm font-medium text-white/90">{s.label}</span>
              </div>
              <p className="mt-1.5 text-3xl font-semibold tabular-nums">{s.value}</p>
            </div>
            <img
              src={ppcAssetUrl(kpiVisual(s.visual, s.value))}
              alt=""
              width={64}
              height={59}
              className="h-14 w-auto shrink-0 drop-shadow-sm"
            />
          </div>
        ))}
      </div>

      {has('tasks.create') && (
        <div className="mb-6">
          <TaskForm />
        </div>
      )}

      <section className="mb-8">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-stone-500">Department status</h2>
        <DepartmentStatus />
      </section>

      {has('admin.access') && (
        <div className="mb-8">
          <RecentDispatches />
        </div>
      )}

      {isLoading && <PpcFeedback state="loading" compact />}
      {error && <PpcFeedback state="error" compact message={`Could not load tasks: ${error.message}`} />}
      {tasks && tasks.length === 0 && <PpcFeedback state="empty" compact />}
      {tasks && tasks.length > 0 && <TaskTable tasks={tasks} />}
    </div>
  )
}

