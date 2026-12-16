import { useState } from 'react'
import { TaskForm } from '../components/TaskForm'
import { TaskTable } from '../components/TaskTable'
import { PpcFeedback } from '../components/PpcFeedback'
import { useDepartments } from '../hooks/useDepartments'
import { useProfile } from '../hooks/useProfile'
import { useTasks } from '../hooks/useTasks'

export function DashboardPage() {
  const { data: profile } = useProfile()
  const { data: departments } = useDepartments()
  const [departmentId, setDepartmentId] = useState('')
  const [status, setStatus] = useState('')
  const { data: tasks, isLoading, error } = useTasks({ departmentId: departmentId || undefined, status: status || undefined })

  const today = new Date().toISOString().slice(0, 10)
  const open = tasks?.filter((t) => t.status === 'pending' || t.status === 'in_progress').length ?? 0
  const inProgress = tasks?.filter((t) => t.status === 'in_progress').length ?? 0
  const late = tasks?.filter((t) => t.planned_end && t.planned_end < today && t.status !== 'completed' && t.status !== 'cancelled').length ?? 0
  const completed = tasks?.filter((t) => t.status === 'completed').length ?? 0

  const stats = [
    { label: 'Open', value: open, accent: 'from-amber-50 to-white border-amber-200', dot: 'bg-amber-500' },
    { label: 'In progress', value: inProgress, accent: 'from-sky-50 to-white border-sky-200', dot: 'bg-sky-500' },
    { label: 'Late', value: late, accent: 'from-red-50 to-white border-red-200', dot: 'bg-red-500' },
    { label: 'Completed', value: completed, accent: 'from-emerald-50 to-white border-emerald-200', dot: 'bg-emerald-500' },
  ]

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Production tasks</h1>
          <p className="mt-0.5 text-sm text-zinc-500">Everything assigned across departments.</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <select
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-800"
          >
            <option value="">All departments</option>
            {departments?.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-800"
          >
            <option value="">All statuses</option>
            <option value="pending">Pending</option>
            <option value="in_progress">In progress</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s, i) => (
          <div
            key={s.label}
            className={`animate-rise animate-rise-${Math.min(i, 3)} rounded-lg border bg-gradient-to-br p-4 transition hover:-translate-y-0.5 hover:shadow-md ${s.accent}`}
          >
            <div className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${s.dot}`} />
              <span className="text-sm text-zinc-600">{s.label}</span>
            </div>
            <p className="mt-1.5 text-2xl font-semibold tabular-nums text-zinc-900">{s.value}</p>
          </div>
        ))}
      </div>

      {profile && ['ppc', 'admin', 'master_admin'].includes(profile.role) && (
        <div className="mb-6">
          <TaskForm />
        </div>
      )}

      {isLoading && <PpcFeedback state="loading" compact />}
      {error && <PpcFeedback state="error" compact message={`Could not load tasks: ${error.message}`} />}
      {tasks && tasks.length === 0 && (
        <PpcFeedback state={departmentId || status ? 'empty' : 'all-clear'} compact />
      )}
      {tasks && tasks.length > 0 && <TaskTable tasks={tasks} />}
    </div>
  )
}

