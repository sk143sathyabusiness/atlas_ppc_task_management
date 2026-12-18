import { Link, useNavigate, useParams } from 'react-router-dom'
import { ProgressEditor } from '../components/ProgressEditor'
import { MentionPicker } from '../components/MentionPicker'
import { TaskEditor } from '../components/TaskEditor'
import { PpcFeedback, taskVisual } from '../components/PpcFeedback'
import { useTask, useTaskProgress } from '../hooks/useTask'
import { useCalendar } from '../hooks/useCalendar'
import { workdaysBetween } from '../lib/workday'

export function TaskDetailPage() {
  const { id } = useParams()
  const { data: task, isLoading, error } = useTask(id)
  const { data: history } = useTaskProgress(id)
  const { data: calendar } = useCalendar()
  const navigate = useNavigate()

  if (isLoading) return <div className="h-40 animate-pulse rounded-lg bg-stone-100" />
  if (error || !task) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        Task not found.
      </div>
    )
  }

  const pct = Math.min(100, Math.round((task.done / task.quantity) * 100))
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const overdue = task.planned_end ? new Date(`${task.planned_end}T00:00:00`) < today : false
  const lastActivity = history?.[0]?.created_at ?? task.created_at
  const stalled =
    !overdue &&
    task.status !== 'completed' &&
    workdaysBetween(new Date(lastActivity), new Date(), calendar ?? []) >= 5

  return (
    <div className="max-w-3xl">
      <Link to="/" className="text-sm text-stone-500 hover:text-stone-800">← Back to tasks</Link>

      <div className="mt-4 rounded-lg border border-stone-200 bg-white p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-stone-900">{task.title}</h1>
            <p className="mt-1 text-sm text-stone-500">
              {task.departments?.name ?? 'Unknown department'}
              {task.style_ref ? ` · ${task.style_ref}` : ''}
            </p>
          </div>
          <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700">
            Priority {task.priority}
          </span>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-stone-500">Progress</dt>
            <dd className="mt-0.5 font-medium tabular-nums text-stone-900">{task.done}/{task.quantity} ({pct}%)</dd>
          </div>
          <div>
            <dt className="text-stone-500">Status</dt>
            <dd className="mt-0.5 font-medium text-stone-900">{task.status.replace('_', ' ')}</dd>
          </div>
          <div>
            <dt className="text-stone-500">Planned start</dt>
            <dd className="mt-0.5 tabular-nums text-stone-900">{task.planned_start ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-stone-500">Planned end</dt>
            <dd className="mt-0.5 tabular-nums text-stone-900">{task.planned_end ?? '—'}</dd>
          </div>
        </dl>

        <div className="mt-5">
          <PpcFeedback
            state={taskVisual({ quantity: task.quantity, done: task.done, overdue, stalled })}
            task={{ quantity: task.quantity, done: task.done }}
          />
        </div>
      </div>

      <div className="mt-6">
        <ProgressEditor task={task} />
        {history && history.length > 0 && (
          <p className="mt-2 text-xs text-stone-500">
            Last entry by{' '}
            <span className="font-medium text-stone-700">
              {history[0].profiles?.full_name ?? history[0].profiles?.email ?? 'someone'}
            </span>{' '}
            · {new Date(history[0].created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} (+
            {history[0].delta_units} units)
          </p>
        )}
      </div>

      <div className="mt-6 space-y-4">
        <TaskEditor task={task} onDeleted={() => navigate('/')} />
        <MentionPicker taskId={task.id} />
      </div>

      <div className="mt-6">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-stone-500">Progress history</h2>
        <ul className="divide-y divide-stone-200 rounded-lg border border-stone-200 bg-white">
          {history?.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-stone-500">No progress reported yet.</li>
          )}
          {history?.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <span className="font-medium tabular-nums text-emerald-700">+{p.delta_units}</span>
              <span className="text-stone-700">{p.profiles?.full_name ?? p.profiles?.email ?? 'Unknown'}</span>
              {p.note && <span className="text-stone-500">“{p.note}”</span>}
              <span className="ml-auto tabular-nums text-xs text-stone-400">
                {new Date(p.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

