import { Link, useNavigate, useParams } from 'react-router-dom'
import { ProgressEditor } from '../components/ProgressEditor'
import { MentionPicker } from '../components/MentionPicker'
import { TaskEditor } from '../components/TaskEditor'
import { PpcFeedback, taskVisual } from '../components/PpcFeedback'
import { Icon } from '../components/icons'
import { Avatar, Badge, KeyValue, ProgressBar } from '../components/ui'
import { useTask, useTaskProgress } from '../hooks/useTask'
import { useCalendar } from '../hooks/useCalendar'
import { workdaysBetween } from '../lib/workday'

const statusTone = {
  pending: 'neutral',
  in_progress: 'sky',
  completed: 'emerald',
  cancelled: 'rose',
} as const

export function TaskDetailPage() {
  const { id } = useParams()
  const { data: task, isLoading, error } = useTask(id)
  const { data: history } = useTaskProgress(id)
  const { data: calendar } = useCalendar()
  const navigate = useNavigate()

  if (isLoading) {
    return (
      <div className="mx-auto max-w-3xl space-y-3">
        <div className="skeleton h-6 w-32 rounded-lg" />
        <div className="skeleton h-64 rounded-2xl" />
      </div>
    )
  }
  if (error || !task) {
    return (
      <div className="mx-auto max-w-3xl">
        <Link to="/" className="inline-flex items-center gap-1 text-sm text-stone-500 hover:text-stone-800">
          <Icon name="chevronLeft" size={14} /> Back to tasks
        </Link>
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-6 text-center">
          <Icon name="alert" size={22} className="mx-auto mb-2 text-rose-400" />
          <p className="text-sm font-medium text-rose-800">Task not found</p>
          <p className="mt-1 text-xs text-rose-600">It may have been deleted, or you may not have access to it.</p>
        </div>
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
  const visual = taskVisual({ quantity: task.quantity, done: task.done, overdue, stalled })
  const remaining = Math.max(0, task.quantity - task.done)

  return (
    <div className="mx-auto max-w-4xl">
      <Link to="/" className="inline-flex items-center gap-1 text-sm text-stone-500 transition hover:text-stone-800">
        <Icon name="chevronLeft" size={14} /> Back to tasks
      </Link>

      <div className="mt-3 grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          {/* header card */}
          <section className="card animate-rise overflow-hidden">
            <div className="flex items-start gap-3 p-5 pb-4">
              <span
                className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-bold tabular-nums ${
                  task.priority <= 2 ? 'bg-rose-100 text-rose-700' : 'bg-brand-100 text-brand-800'
                }`}
              >
                {task.priority}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-semibold leading-tight tracking-tight text-stone-900">{task.title}</h1>
                  <Badge tone={statusTone[task.status]} dot>
                    {task.revoked_at ? 'Revoked' : task.status.replace('_', ' ')}
                  </Badge>
                  {overdue && <Badge tone="rose">overdue</Badge>}
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-stone-500">
                  <span className="inline-flex items-center gap-1">
                    <Icon name="building" size={13} /> {task.departments?.name ?? 'Unknown department'}
                  </span>
                  {task.style_ref && (
                    <>
                      <span className="text-stone-300">·</span>
                      <span className="font-mono text-xs">{task.style_ref}</span>
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="px-5">
              <div className="mb-1.5 flex items-baseline justify-between text-sm">
                <span className="text-stone-500">Production progress</span>
                <span className="font-semibold tabular-nums text-stone-900">
                  {task.done.toLocaleString('en-IN')} / {task.quantity.toLocaleString('en-IN')} · {pct}%
                </span>
              </div>
              <ProgressBar value={pct} tone={pct >= 100 ? 'emerald' : overdue ? 'rose' : 'brand'} />
              <p className="mt-1 text-xs text-stone-400">{remaining.toLocaleString('en-IN')} units remaining</p>
            </div>

            {task.revoked_at && (
              <p className="mx-5 mb-3 flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2 text-xs leading-relaxed text-rose-700">
                <Icon name="revoke" size={13} className="mt-0.5 shrink-0" />
                <span>
                  This assignment was revoked on{' '}
                  {new Date(task.revoked_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}.
                  {task.revoke_reason ? ` Reason: ${task.revoke_reason}.` : ''}
                </span>
              </p>
            )}

            <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-stone-100 px-5 py-4 sm:grid-cols-4">
              <KeyValue label="Planned start">{task.planned_start ?? '—'}</KeyValue>
              <KeyValue label="Planned end">
                <span className={overdue ? 'text-rose-600' : ''}>{task.planned_end ?? '—'}</span>
              </KeyValue>
              <KeyValue label="Priority">{task.priority} of 5</KeyValue>
              <KeyValue label="Created">
                {new Date(task.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
              </KeyValue>
            </dl>
          </section>

          {task.production_line_id ? <Link className="btn btn-primary" to={`/production?line=${task.production_line_id}`}>Open trip and report progress</Link> : <ProgressEditor task={task} />}

          {history && history.length > 0 && (
            <section className="card animate-rise overflow-hidden">
              <div className="flex items-center gap-2 border-b border-stone-100 px-4 py-2.5">
                <Icon name="activity" size={15} className="text-stone-400" />
                <h2 className="text-sm font-semibold text-stone-900">Progress history</h2>
                <span className="ml-auto text-[11px] text-stone-400">{history.length} entries</span>
              </div>
              <ul className="divide-y divide-stone-100">
                {history.map((p, i) => (
                  <li key={p.id} className={`flex items-start gap-3 px-4 py-3 ${i === 0 ? 'bg-brand-50/30' : ''}`}>
                    <Avatar
                      initials={(p.profiles?.full_name ?? p.profiles?.email ?? '?').slice(0, 2).toUpperCase()}
                      seed={p.reported_by}
                      size="xs"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-stone-800">
                        <span className="font-medium">{p.profiles?.full_name ?? p.profiles?.email ?? 'Unknown'}</span>{' '}
                        reported{' '}
                        <span className="font-semibold tabular-nums text-emerald-700">+{p.delta_units}</span> units
                      </p>
                      {p.note && <p className="mt-0.5 text-xs italic text-stone-500">“{p.note}”</p>}
                    </div>
                    <span className="shrink-0 text-[11px] tabular-nums text-stone-400">
                      {new Date(p.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {history?.length === 0 && (
            <div className="card px-4 py-8 text-center text-sm text-stone-500">
              No progress reported yet. The first report starts the history.
            </div>
          )}
        </div>

        <aside className="space-y-4">
          <div className="card animate-rise delay-1 p-4">
            <h2 className="mb-2 text-sm font-semibold text-stone-900">Status</h2>
            <PpcFeedback state={visual} task={{ quantity: task.quantity, done: task.done }} compact />
          </div>

          <div className="card animate-rise delay-2 p-4">
            <h2 className="mb-2.5 flex items-center gap-1.5 text-sm font-semibold text-stone-900">
              <Icon name="settings" size={14} className="text-stone-400" /> Actions
            </h2>
            <div className="space-y-2">
              {!task.production_line_id && <TaskEditor task={task} onDeleted={() => navigate('/')} />}
              <MentionPicker taskId={task.id} />
            </div>
          </div>

          {lastActivity && (
            <div className="card animate-rise delay-3 p-4">
              <h2 className="mb-2 text-sm font-semibold text-stone-900">Last activity</h2>
              <p className="text-xs leading-relaxed text-stone-500">
                {history?.[0]
                  ? `${history[0].profiles?.full_name ?? history[0].profiles?.email ?? 'Someone'} reported +${history[0].delta_units} units on ${new Date(history[0].created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}.`
                  : `Created ${new Date(task.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}. No progress reported yet.`}
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
