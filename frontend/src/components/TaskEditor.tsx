import { useState, type FormEvent } from 'react'
import { useDepartments } from '../hooks/useDepartments'
import { useMyPermissions } from '../hooks/usePermissions'
import { useDeleteTask, useUpdateTask } from '../hooks/useTasks'
import type { TaskWithDepartment } from '../lib/types'

const input =
  'mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20'
const label = 'block text-sm font-medium text-stone-800'

export function TaskEditor({ task, onDeleted }: { task: TaskWithDepartment; onDeleted: () => void }) {
  const { data: departments } = useDepartments()
  const { has } = useMyPermissions()
  const update = useUpdateTask()
  const remove = useDeleteTask()
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')
    const fd = new FormData(e.currentTarget)
    try {
      await update.mutateAsync({
        id: task.id,
        title: String(fd.get('title')),
        style_ref: (fd.get('style_ref') as string) || null,
        quantity: Number(fd.get('quantity')),
        department_id: String(fd.get('department_id')),
        priority: Number(fd.get('priority')),
        planned_start: (fd.get('planned_start') as string) || null,
        planned_end: (fd.get('planned_end') as string) || null,
      })
      setEditing(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save task')
    }
  }

  if (!editing) {
    const canEdit = has('tasks.edit')
    const canStatus = has('tasks.status')
    const canDelete = has('tasks.delete')
    if (!canEdit && !canStatus && !canDelete) return null
    return (
      <div className="flex flex-wrap gap-2">
        {canEdit && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm text-stone-700 transition hover:bg-stone-100"
          >
            Edit task
          </button>
        )}
        {canStatus && task.status !== 'cancelled' && task.status !== 'completed' && (
          <button
            type="button"
            onClick={() => update.mutate({ id: task.id, status: 'cancelled' })}
            className="rounded-lg border border-amber-200 px-3 py-1.5 text-sm text-amber-700 transition hover:bg-amber-50"
          >
            Cancel task
          </button>
        )}
        {canDelete && (
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Delete this task and its progress history?')) {
                remove.mutate(task.id, { onSuccess: onDeleted })
              }
            }}
            className="rounded-lg border border-red-200 px-3 py-1.5 text-sm text-red-600 transition hover:bg-red-50"
          >
            Delete
          </button>
        )}
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="rounded-lg border border-stone-200 bg-white p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="edit-title" className={label}>Title</label>
          <input id="edit-title" name="title" required defaultValue={task.title} className={input} />
        </div>
        <div>
          <label htmlFor="edit-style" className={label}>Style ref</label>
          <input id="edit-style" name="style_ref" defaultValue={task.style_ref ?? ''} className={input} />
        </div>
        <div>
          <label htmlFor="edit-quantity" className={label}>Quantity (units)</label>
          <input id="edit-quantity" name="quantity" type="number" min={task.done || 1} required defaultValue={task.quantity} className={input} />
        </div>
        <div>
          <label htmlFor="edit-department" className={label}>Department</label>
          <select id="edit-department" name="department_id" required defaultValue={task.department_id} className={input}>
            {departments?.filter((d) => d.is_assignable).map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="edit-priority" className={label}>Priority</label>
          <select id="edit-priority" name="priority" defaultValue={String(task.priority)} className={input}>
            {[1, 2, 3, 4, 5].map((p) => (
              <option key={p} value={p}>{p}{p === 1 ? ' (highest)' : ''}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="edit-start" className={label}>Planned start</label>
          <input id="edit-start" name="planned_start" type="date" defaultValue={task.planned_start ?? ''} className={input} />
        </div>
        <div>
          <label htmlFor="edit-end" className={label}>Planned end</label>
          <input id="edit-end" name="planned_end" type="date" defaultValue={task.planned_end ?? ''} className={input} />
        </div>
      </div>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      <div className="mt-4 flex gap-2">
        <button type="submit" disabled={update.isPending} className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-800 active:scale-[0.98] disabled:opacity-60">
          {update.isPending ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={() => setEditing(false)} className="rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-700 transition hover:bg-stone-100">
          Cancel
        </button>
      </div>
    </form>
  )
}
