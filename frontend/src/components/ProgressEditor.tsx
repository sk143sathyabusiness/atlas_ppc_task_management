import { useState, type FormEvent } from 'react'
import { useMyPermissions } from '../hooks/usePermissions'
import { useReportProgress } from '../hooks/useTasks'
import type { TaskWithDepartment } from '../lib/types'
import { PpcFeedback } from './PpcFeedback'

export function ProgressEditor({ task }: { task: TaskWithDepartment }) {
  const { has } = useMyPermissions()
  const report = useReportProgress()
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const remaining = task.quantity - task.done
  const complete = remaining <= 0

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    const form = e.currentTarget
    const fd = new FormData(form)
    const delta = Number(fd.get('delta'))
    if (!Number.isInteger(delta) || delta <= 0) {
      setError('Enter a whole number of units above 0.')
      return
    }
    try {
      await report.mutateAsync({ taskId: task.id, delta, note: (fd.get('note') as string) || undefined })
      form.reset()
      setSaved(true)
      setTimeout(() => setSaved(false), 4000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not report progress')
    }
  }

  if (!has('progress.report')) return null

  if (complete) {
    return (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
        Task complete: {task.done}/{task.quantity} units reported.
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <form onSubmit={onSubmit} className="rounded-lg border border-stone-200 bg-white p-4">
      <p className="text-sm font-medium text-stone-800">
        Report progress <span className="font-normal text-stone-500">({remaining} units remaining)</span>
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <input
          name="delta"
          type="number"
          min={1}
          max={remaining}
          required
          placeholder="Units done now"
          className="w-36 rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
        />
        <input
          name="note"
          placeholder="Note (optional)"
          className="min-w-48 flex-1 rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
        />
        <button
          type="submit"
          disabled={report.isPending}
          className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-800 active:scale-[0.98] disabled:opacity-60"
        >
          {report.isPending ? 'Saving…' : 'Add progress'}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </form>
      {saved && <PpcFeedback state="progress-saved" task={{ quantity: task.quantity, done: task.done }} compact />}
    </div>
  )
}
