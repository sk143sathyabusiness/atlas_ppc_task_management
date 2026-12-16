import { Link } from 'react-router-dom'
import type { TaskWithDepartment } from '../lib/types'
import { PpcFeedback } from './PpcFeedback'

interface Props {
  tasks: TaskWithDepartment[]
  onAcknowledge: () => void
}

export function DailyPopup({ tasks, onAcknowledge }: Props) {
  const today = new Date().toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-zinc-950/40 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-labelledby="daily-popup-title" className="w-full max-w-lg rounded-lg border border-zinc-200 bg-white shadow-2xl">
        <div className="border-b border-zinc-200 px-6 py-4">
          <h2 id="daily-popup-title" className="text-lg font-semibold tracking-tight text-zinc-900">
            Today&apos;s open tasks
          </h2>
          <p className="mt-0.5 text-sm text-zinc-500">{today} · {tasks.length} incomplete</p>
        </div>
        <div className="px-6 pt-4">
          <PpcFeedback state="reminder" compact />
        </div>
        <ul className="max-h-80 divide-y divide-zinc-100 overflow-y-auto">
          {tasks.map((t) => {
            const overdue = t.planned_end && t.planned_end < new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
            return (
              <li key={t.id} className="flex items-center gap-3 px-6 py-3">
                <span
                  className={`inline-grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums ${
                    t.priority <= 2 ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {t.priority}
                </span>
                <div className="min-w-0">
                  <Link to={`/tasks/${t.id}`} className="block truncate text-sm font-medium text-zinc-900 hover:underline">
                    {t.title}
                  </Link>
                  <p className="text-xs text-zinc-500">
                    {t.departments?.name} · {t.done}/{t.quantity} done
                    {overdue && <span className="ml-1 font-medium text-red-600">· overdue</span>}
                  </p>
                </div>
              </li>
            )
          })}
        </ul>
        <div className="flex justify-end border-t border-zinc-200 px-6 py-4">
          <button
            type="button"
            onClick={onAcknowledge}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 active:scale-[0.98]"
          >
            Got it, start the day
          </button>
        </div>
      </div>
    </div>
  )
}
