import { Link } from 'react-router-dom'
import type { TaskStatus, TaskWithDepartment } from '../lib/types'

const statusStyle: Record<TaskStatus, string> = {
  pending: 'bg-stone-100 text-stone-700',
  in_progress: 'bg-sky-100 text-sky-800',
  completed: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-red-100 text-red-700',
}

const statusLabel: Record<TaskStatus, string> = {
  pending: 'Pending',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

function ProgressBar({ done, quantity }: { done: number; quantity: number }) {
  const pct = Math.min(100, Math.round((done / quantity) * 100))
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-28 overflow-hidden rounded-full bg-stone-200">
        <div
          className={`h-full rounded-full ${pct >= 100 ? 'bg-emerald-500' : 'bg-brand-500'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="tabular-nums text-xs text-stone-600">
        {done}/{quantity}
      </span>
    </div>
  )
}

export function TaskTable({ tasks }: { tasks: TaskWithDepartment[] }) {
  if (tasks.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-stone-300 bg-white px-6 py-16 text-center">
        <p className="text-sm font-medium text-stone-700">No tasks yet</p>
        <p className="mt-1 text-sm text-stone-500">Assign the first production task to get started.</p>
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-lg border border-stone-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
          <tr>
            <th className="px-4 py-3 font-medium">Pri</th>
            <th className="px-4 py-3 font-medium">Task</th>
            <th className="px-4 py-3 font-medium">Department</th>
            <th className="px-4 py-3 font-medium">Progress</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 font-medium">Planned end</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {tasks.map((t) => (
            <tr key={t.id} className="transition hover:bg-stone-50">
              <td className="px-4 py-3">
                <span
                  className={`inline-grid h-6 w-6 place-items-center rounded-full text-xs font-semibold tabular-nums ${
                    t.priority <= 2 ? 'bg-red-100 text-red-700' : t.priority === 3 ? 'bg-brand-100 text-brand-800' : 'bg-stone-100 text-stone-600'
                  }`}
                >
                  {t.priority}
                </span>
              </td>
              <td className="px-4 py-3">
                <Link to={`/tasks/${t.id}`} className="font-medium text-stone-900 hover:underline">
                  {t.title}
                </Link>
                {t.style_ref && <div className="text-xs text-stone-500">{t.style_ref}</div>}
              </td>
              <td className="px-4 py-3 text-stone-700">{t.departments?.name ?? '—'}</td>
              <td className="px-4 py-3"><ProgressBar done={t.done} quantity={t.quantity} /></td>
              <td className="px-4 py-3">
                <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${statusStyle[t.status]}`}>
                  {statusLabel[t.status]}
                </span>
              </td>
              <td className="px-4 py-3 tabular-nums text-stone-700">{t.planned_end ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
