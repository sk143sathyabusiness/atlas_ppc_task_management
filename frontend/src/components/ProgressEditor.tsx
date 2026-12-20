import { useState, type FormEvent } from 'react'
import { useMyPermissions } from '../hooks/usePermissions'
import { useReportProgress } from '../hooks/useTasks'
import type { TaskWithDepartment } from '../lib/types'
import { PpcFeedback } from './PpcFeedback'
import { Icon } from './icons'
import { ProgressBar } from './ui'

export function ProgressEditor({ task }: { task: TaskWithDepartment }) {
  const { has } = useMyPermissions()
  const report = useReportProgress()
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [delta, setDelta] = useState('')
  const remaining = task.quantity - task.done
  const complete = remaining <= 0
  const inputDelta = Number(delta)
  const projected = Number.isFinite(inputDelta) && inputDelta > 0 ? Math.min(remaining, inputDelta) : 0
  const projectedPct = task.quantity > 0 ? Math.min(100, ((task.done + projected) / task.quantity) * 100) : 0

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    const form = e.currentTarget
    const fd = new FormData(form)
    const value = Number(fd.get('delta'))
    if (!Number.isInteger(value) || value <= 0) {
      setError('Enter a whole number of units above 0.')
      return
    }
    try {
      await report.mutateAsync({ taskId: task.id, delta: value, note: (fd.get('note') as string) || undefined })
      form.reset()
      setDelta('')
      setSaved(true)
      setTimeout(() => setSaved(false), 4000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not report progress')
    }
  }

  if (!has('progress.report')) return null

  if (complete) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
        <Icon name="checkCircle" size={17} />
        <span>
          <span className="font-semibold">Target reached</span> — {task.done.toLocaleString('en-IN')}/{task.quantity.toLocaleString('en-IN')} units reported.
        </span>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <form onSubmit={onSubmit} className="card animate-rise overflow-hidden">
        <div className="flex items-center gap-2 border-b border-stone-100 px-4 py-2.5">
          <Icon name="trending" size={15} className="text-emerald-600" />
          <h2 className="text-sm font-semibold text-stone-900">Report progress</h2>
          <span className="ml-auto text-[11px] text-stone-500">
            {remaining.toLocaleString('en-IN')} units remaining
          </span>
        </div>
        <div className="p-4">
          <div className="flex flex-wrap gap-2">
            <div className="w-40">
              <label htmlFor="progress-delta" className="sr-only">Units done now</label>
              <input
                id="progress-delta"
                name="delta"
                type="number"
                min={1}
                max={remaining}
                required
                value={delta}
                onChange={(e) => setDelta(e.target.value)}
                placeholder="Units done now"
                className="field"
              />
            </div>
            <div className="min-w-48 flex-1">
              <label htmlFor="progress-note" className="sr-only">Note (optional)</label>
              <input id="progress-note" name="note" placeholder="Note (optional)" className="field" />
            </div>
            <button type="submit" disabled={report.isPending || !(inputDelta > 0)} className="btn btn-primary">
              {report.isPending ? 'Saving…' : 'Add progress'}
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {[10, 25, 50, 100].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setDelta(String(Math.min(n, remaining)))}
                className="rounded-full border border-stone-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-stone-600 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800"
              >
                +{Math.min(n, remaining)}
              </button>
            ))}
            {delta && inputDelta > 0 && (
              <button
                type="button"
                onClick={() => setDelta(String(remaining))}
                className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 transition hover:bg-emerald-100"
              >
                Finish all {remaining.toLocaleString('en-IN')}
              </button>
            )}
          </div>

          {delta && inputDelta > 0 && (
            <div className="mt-4 rounded-lg border border-brand-200 bg-brand-50/50 p-3">
              <div className="mb-1.5 flex items-baseline justify-between text-xs">
                <span className="text-stone-600">
                  After this report: <span className="font-semibold tabular-nums text-stone-900">{(task.done + projected).toLocaleString('en-IN')}</span> of {task.quantity.toLocaleString('en-IN')}
                </span>
                <span className="font-semibold tabular-nums text-brand-800">{Math.round(projectedPct)}%</span>
              </div>
              <ProgressBar value={projectedPct} tone={projectedPct >= 100 ? 'emerald' : 'brand'} />
            </div>
          )}

          {error && (
            <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
              <Icon name="alert" size={14} /> {error}
            </p>
          )}
        </div>
      </form>
      {saved && <PpcFeedback state="progress-saved" task={{ quantity: task.quantity, done: task.done }} compact />}
    </div>
  )
}
