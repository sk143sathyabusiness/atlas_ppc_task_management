import { Link } from 'react-router-dom'
import type { TaskStatus, TaskWithDepartment } from '../lib/types'
import { Badge, ProgressBar } from './ui'
import { Icon } from './icons'

const statusTone: Record<TaskStatus, 'neutral' | 'sky' | 'emerald' | 'rose'> = {
  pending: 'neutral',
  in_progress: 'sky',
  completed: 'emerald',
  cancelled: 'rose',
}

const statusLabel: Record<TaskStatus, string> = {
  pending: 'Pending',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
}

const todayKey = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

export function TaskTable({ tasks }: { tasks: TaskWithDepartment[] }) {
  const today = todayKey()

  if (tasks.length === 0) {
    return (
      <div className="card flex flex-col items-center px-6 py-14 text-center">
        <span className="mb-3 grid h-12 w-12 place-items-center rounded-2xl border border-stone-200 bg-stone-50 text-stone-400">
          <Icon name="inbox" size={22} />
        </span>
        <p className="text-sm font-semibold text-stone-800">No tasks yet</p>
        <p className="mt-1 text-sm text-stone-500">Assign the first production task to get started.</p>
      </div>
    )
  }

  return (
    <div className="card overflow-hidden">
      <div className="scroll-thin overflow-x-auto">
        <table className="w-full min-w-[46rem] text-left text-sm">
          <thead>
            <tr className="border-b border-stone-100 bg-stone-50/70">
              <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-stone-400">Pri</th>
              <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-stone-400">Task</th>
              <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-stone-400">Department</th>
              <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-stone-400">Progress</th>
              <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-stone-400">Status</th>
              <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-stone-400">Planned end</th>
              <th className="w-8 px-2 py-2.5" aria-label="Open" />
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {tasks.map((t) => {
              const late = !!t.planned_end && t.planned_end < today && t.status !== 'completed' && t.status !== 'cancelled'
              const pct = t.quantity > 0 ? Math.round((t.done / t.quantity) * 100) : 0
              return (
                <tr key={t.id} className="group transition hover:bg-brand-50/40">
                  <td className="px-4 py-3">
                    <span
                      className={`inline-grid h-7 w-7 place-items-center rounded-lg text-xs font-bold tabular-nums ${
                        t.priority <= 2
                          ? 'bg-rose-100 text-rose-700'
                          : t.priority === 3
                            ? 'bg-brand-100 text-brand-800'
                            : 'bg-stone-100 text-stone-500'
                      }`}
                    >
                      {t.priority}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <Link to={`/tasks/${t.id}`} className="font-medium text-stone-900 group-hover:text-brand-800 group-hover:underline">
                      {t.title}
                    </Link>
                    {t.style_ref && <div className="mt-0.5 font-mono text-[11px] text-stone-400">{t.style_ref}</div>}
                    {t.revoked_at && (
                      <div className="mt-0.5 text-[11px] text-rose-600">
                        Revoked{t.revoke_reason ? ` · ${t.revoke_reason}` : ''}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {t.departments ? (
                      <span className="inline-flex items-center gap-1.5 text-stone-700">
                        <span className="grid h-6 w-6 place-items-center rounded-md bg-stone-100 text-[9px] font-bold uppercase text-stone-500">
                          {t.departments.code.slice(0, 3)}
                        </span>
                        {t.departments.name}
                      </span>
                    ) : (
                      <span className="text-stone-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="w-36">
                      <div className="mb-1 flex items-baseline justify-between text-[11px]">
                        <span className="tabular-nums text-stone-500">
                          {t.done.toLocaleString('en-IN')}/{t.quantity.toLocaleString('en-IN')}
                        </span>
                        <span className="font-medium tabular-nums text-stone-600">{pct}%</span>
                      </div>
                      <ProgressBar value={pct} tone={pct >= 100 ? 'emerald' : late ? 'rose' : 'brand'} size="sm" />
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {t.revoked_at ? (
                      <Badge tone="rose" dot>
                        Revoked
                      </Badge>
                    ) : (
                      <Badge tone={statusTone[t.status]} dot>
                        {statusLabel[t.status]}
                      </Badge>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`tabular-nums ${late ? 'font-medium text-rose-600' : 'text-stone-600'}`}>
                      {t.planned_end ?? '—'}
                    </span>
                    {late && <div className="text-[10px] font-medium uppercase tracking-wide text-rose-500">overdue</div>}
                  </td>
                  <td className="px-2 py-3">
                    <Link
                      to={`/tasks/${t.id}`}
                      aria-label={`Open ${t.title}`}
                      className="grid h-7 w-7 place-items-center rounded-lg text-stone-300 transition group-hover:bg-stone-900 group-hover:text-white"
                    >
                      <Icon name="chevronRight" size={14} />
                    </Link>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
