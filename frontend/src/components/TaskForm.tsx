import { useState, type FormEvent } from 'react'
import { useCreateTask } from '../hooks/useTasks'
import { useDepartments } from '../hooks/useDepartments'
import { PpcFeedback } from './PpcFeedback'

const input =
  'mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20'
const label = 'block text-sm font-medium text-stone-800'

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
          className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-800 active:scale-[0.98]"
        >
          New task
        </button>
        {createdQuantity !== null && (
          <PpcFeedback state="assigned" task={{ quantity: createdQuantity, done: 0 }} compact />
        )}
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="title" className={label}>Title</label>
          <input id="title" name="title" required placeholder="Cut 500 pcs of Style X" className={input} />
        </div>
        <div>
          <label htmlFor="style_ref" className={label}>Style ref</label>
          <input id="style_ref" name="style_ref" placeholder="ST-2026-014" className={input} />
        </div>
        <div>
          <label htmlFor="quantity" className={label}>Quantity (units)</label>
          <input id="quantity" name="quantity" type="number" min={1} required className={input} />
        </div>
        <div>
          <label htmlFor="department_id" className={label}>Department</label>
          <select id="department_id" name="department_id" required className={input}>
            <option value="">Select…</option>
            {departments?.filter((d) => d.is_assignable).map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="priority" className={label}>Priority</label>
          <select id="priority" name="priority" defaultValue={3} className={input}>
            {[1, 2, 3, 4, 5].map((p) => (
              <option key={p} value={p}>{p}{p === 1 ? ' (highest)' : ''}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="planned_start" className={label}>Planned start</label>
          <input id="planned_start" name="planned_start" type="date" className={input} />
        </div>
        <div>
          <label htmlFor="planned_end" className={label}>Planned end</label>
          <input id="planned_end" name="planned_end" type="date" className={input} />
        </div>
      </div>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      <div className="mt-5 flex gap-2">
        <button
          type="submit"
          disabled={create.isPending}
          className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-800 active:scale-[0.98] disabled:opacity-60"
        >
          {create.isPending ? 'Creating…' : 'Create task'}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-700 transition hover:bg-stone-100"
        >
          Cancel
        </button>
      </div>
    </form>
  )
}
