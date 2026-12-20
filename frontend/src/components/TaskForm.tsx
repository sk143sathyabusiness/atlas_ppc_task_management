import { useState, type FormEvent } from 'react'
import { useCreateTask } from '../hooks/useTasks'
import { useDepartments } from '../hooks/useDepartments'
import { PpcFeedback } from './PpcFeedback'
import { Icon } from './icons'

export function TaskForm() {
  const { data: departments } = useDepartments()
  const create = useCreateTask()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [createdQuantity, setCreatedQuantity] = useState<number | null>(null)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    const form = e.currentTarget
    const fd = new FormData(form)
    const quantity = Number(fd.get('quantity'))
    try {
      await create.mutateAsync({
        title: String(fd.get('title')),
        style_ref: (fd.get('style_ref') as string) || null,
        quantity,
        department_id: String(fd.get('department_id')),
        priority: Number(fd.get('priority')),
        planned_start: (fd.get('planned_start') as string) || null,
        planned_end: (fd.get('planned_end') as string) || null,
      })
      form.reset()
      setOpen(false)
      setCreatedQuantity(quantity)
      setTimeout(() => setCreatedQuantity(null), 5000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create task')
    }
  }

  if (!open) {
    return (
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="card card-lift sheen group flex w-full items-center gap-3 p-4 text-left"
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-stone-900 text-white transition group-hover:scale-105">
            <Icon name="plus" size={17} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-stone-900">New task</span>
            <span className="block text-xs text-stone-500">Assign work to a department with a target quantity</span>
          </span>
          <Icon name="arrowRight" size={15} className="text-stone-300 transition group-hover:translate-x-0.5 group-hover:text-stone-600" />
        </button>
        {createdQuantity !== null && (
          <PpcFeedback state="assigned" task={{ quantity: createdQuantity, done: 0 }} compact />
        )}
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="card animate-pop overflow-hidden">
      <div className="flex items-center gap-2 border-b border-stone-100 bg-stone-50/60 px-4 py-2.5">
        <Icon name="plus" size={15} className="text-brand-600" />
        <h2 className="text-sm font-semibold text-stone-900">New production task</h2>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close form"
          className="ml-auto rounded-lg p-1 text-stone-400 transition hover:bg-stone-200 hover:text-stone-700"
        >
          <Icon name="x" size={15} />
        </button>
      </div>

      <div className="grid gap-3 p-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="title" className="label">Title</label>
          <input id="title" name="title" required placeholder="Cut 500 pcs of Style X" className="field mt-1" autoFocus />
        </div>
        <div>
          <label htmlFor="style_ref" className="label">Style ref</label>
          <input id="style_ref" name="style_ref" placeholder="ST-2026-014" className="field mt-1" />
        </div>
        <div>
          <label htmlFor="quantity" className="label">Quantity (units)</label>
          <input id="quantity" name="quantity" type="number" min={1} required placeholder="500" className="field mt-1" />
        </div>
        <div>
          <label htmlFor="department_id" className="label">Department</label>
          <select id="department_id" name="department_id" required className="field mt-1">
            <option value="">Select…</option>
            {departments?.filter((d) => d.is_assignable).map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="priority" className="label">Priority</label>
          <select id="priority" name="priority" defaultValue={3} className="field mt-1">
            {[1, 2, 3, 4, 5].map((p) => (
              <option key={p} value={p}>{p}{p === 1 ? ' (highest)' : p === 5 ? ' (lowest)' : ''}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="planned_start" className="label">Planned start</label>
          <input id="planned_start" name="planned_start" type="date" className="field mt-1" />
        </div>
        <div>
          <label htmlFor="planned_end" className="label">Planned end</label>
          <input id="planned_end" name="planned_end" type="date" className="field mt-1" />
        </div>
      </div>

      {error && (
        <p className="mx-4 mb-3 flex items-start gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          <Icon name="alert" size={14} className="mt-0.5 shrink-0" /> {error}
        </p>
      )}

      <div className="flex items-center gap-2 border-t border-stone-100 bg-stone-50/60 px-4 py-3">
        <button type="submit" disabled={create.isPending} className="btn btn-primary">
          {create.isPending ? 'Creating…' : 'Create task'}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost">
          Cancel
        </button>
        <p className="ml-auto hidden text-[11px] text-stone-400 sm:block">Reminders follow the working calendar.</p>
      </div>
    </form>
  )
}
