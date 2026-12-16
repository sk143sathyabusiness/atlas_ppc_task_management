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

      {profile?.role === 'ppc' && (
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
