import { Link } from 'react-router-dom'
import type { TaskWithDepartment } from '../lib/types'
import { PpcFeedback } from './PpcFeedback'
import { Icon } from './icons'
import { ProgressBar } from './ui'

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
    <div className="animate-fade fixed inset-0 z-50 grid place-items-center bg-stone-950/45 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="daily-popup-title"
        className="animate-pop flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-lift"
      >
        <div className="relative shrink-0 overflow-hidden border-b border-stone-100 bg-gradient-to-br from-brand-50 via-white to-white px-6 py-4">
          <div className="bg-dots pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />
          <div className="relative">
            <p className="eyebrow mb-1">Daily check-in</p>
            <h2 id="daily-popup-title" className="text-lg font-semibold tracking-tight text-stone-900">
              Today&apos;s open tasks
            </h2>
            <p className="mt-0.5 text-sm text-stone-500">
              {today} · {tasks.length} incomplete
            </p>
          </div>
        </div>

        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
          <div className="px-5 pt-4">
            <PpcFeedback state="reminder" compact />
          </div>

          <ul className="mt-3 divide-y divide-stone-100">
            {tasks.map((t) => {
              const overdue =
                t.planned_end && t.planned_end < new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
              const pct = t.quantity > 0 ? (t.done / t.quantity) * 100 : 0
              return (
                <li key={t.id} className="flex items-center gap-3 px-6 py-3">
                  <span
                    className={`inline-grid h-7 w-7 shrink-0 place-items-center rounded-lg text-xs font-semibold tabular-nums ${
                      t.priority <= 2 ? 'bg-rose-100 text-rose-700' : 'bg-brand-100 text-brand-800'
                    }`}
                    title={`Priority ${t.priority}`}
                  >
                    {t.priority}
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/tasks/${t.id}`}
                      className="block truncate text-sm font-medium text-stone-900 transition hover:text-brand-700 hover:underline"
                    >
                      {t.title}
                    </Link>
                    <p className="mt-0.5 truncate text-xs text-stone-500">
                      {t.departments?.name} · {t.done}/{t.quantity} done
                      {overdue && <span className="ml-1 font-medium text-rose-600">· overdue</span>}
                    </p>
                    <div className="mt-1.5 max-w-[16rem]">
                      <ProgressBar value={pct} tone={pct >= 100 ? 'emerald' : 'brand'} size="sm" />
                    </div>
                  </div>
                  <Icon name="chevronRight" size={15} className="shrink-0 text-stone-300" />
                </li>
              )
            })}
          </ul>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-stone-100 bg-stone-50/60 px-6 py-4">
          <p className="hidden text-[11px] text-stone-400 sm:block">Review the plan, then start the day.</p>
          <button type="button" onClick={onAcknowledge} className="btn btn-brand ml-auto">
            <Icon name="check" size={15} />
            Got it, start the day
          </button>
        </div>
      </div>
    </div>
  )
}
