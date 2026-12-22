import { useState, type FormEvent } from 'react'
import { useDepartments } from '../hooks/useDepartments'
import { useMyPermissions } from '../hooks/usePermissions'
import { useDeleteTask, useRevokeTasks, useUpdateTask } from '../hooks/useTasks'
import type { TaskWithDepartment } from '../lib/types'
import { Icon } from './icons'

export function TaskEditor({ task, onDeleted }: { task: TaskWithDepartment; onDeleted: () => void }) {
  const { data: departments } = useDepartments()
  const { has } = useMyPermissions()
  const update = useUpdateTask()
  const remove = useDeleteTask()
  const revoke = useRevokeTasks()
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')

  function onRevoke() {
    if (!window.confirm('Revoke this task assignment? The task becomes cancelled and moves to the Archive.')) return
    const reason = window.prompt('Reason (optional):', '') ?? undefined
    setError('')
    revoke.mutate(
      { taskIds: [task.id], reason },
      { onError: (e) => setError(e instanceof Error ? e.message : 'Could not revoke the task') },
    )
  }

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
    const canRevoke = has('tasks.revoke') && (task.status === 'pending' || task.status === 'in_progress')
    if (!canEdit && !canStatus && !canDelete && !canRevoke) return null
    return (
      <div className="space-y-2">
        {canRevoke && (
          <button
            type="button"
            onClick={onRevoke}
            disabled={revoke.isPending}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-rose-700 transition hover:bg-rose-50"
          >
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-rose-100 text-rose-700">
              <Icon name="revoke" size={14} />
            </span>
            <span className="min-w-0 flex-1">{revoke.isPending ? 'Revoking…' : 'Revoke assignment'}</span>
            <Icon name="chevronRight" size={14} className="text-stone-300" />
          </button>
        )}
        {canEdit && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="group flex w-full items-center gap-2.5 rounded-xl border border-stone-200 bg-white px-3 py-2 text-left text-sm font-medium text-stone-800 transition hover:border-stone-300 hover:bg-stone-50"
          >
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-stone-900 text-white transition group-hover:scale-105">
              <Icon name="settings" size={14} />
            </span>
            <span className="min-w-0 flex-1">Edit task</span>
            <Icon name="chevronRight" size={14} className="text-stone-300 transition group-hover:translate-x-0.5 group-hover:text-stone-500" />
          </button>
        )}
        {canStatus && task.status !== 'cancelled' && task.status !== 'completed' && (
          <button
            type="button"
            onClick={() => update.mutate({ id: task.id, status: 'cancelled' })}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-amber-700 transition hover:bg-amber-50"
          >
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-700">
              <Icon name="x" size={14} />
            </span>
            <span className="min-w-0 flex-1">Cancel task</span>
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
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-rose-600 transition hover:bg-rose-50"
          >
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-rose-100 text-rose-600">
              <Icon name="archive" size={14} />
            </span>
            <span className="min-w-0 flex-1">Delete</span>
          </button>
        )}
        {error && (
          <p className="flex items-start gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
            <Icon name="alert" size={13} className="mt-0.5 shrink-0" /> {error}
          </p>
        )}
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="card animate-pop overflow-hidden">
      <div className="flex items-center gap-2 border-b border-stone-100 bg-stone-50/60 px-4 py-2.5">
        <Icon name="settings" size={15} className="text-brand-600" />
        <h2 className="text-sm font-semibold text-stone-900">Edit task</h2>
        <button
          type="button"
          onClick={() => setEditing(false)}
          aria-label="Close form"
          className="ml-auto rounded-lg p-1 text-stone-400 transition hover:bg-stone-200 hover:text-stone-700"
        >
          <Icon name="x" size={15} />
        </button>
      </div>

      <div className="grid gap-3 p-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="edit-title" className="label">Title</label>
          <input id="edit-title" name="title" required defaultValue={task.title} className="field mt-1" />
        </div>
        <div>
          <label htmlFor="edit-style" className="label">Style ref</label>
          <input id="edit-style" name="style_ref" defaultValue={task.style_ref ?? ''} className="field mt-1" />
        </div>
        <div>
          <label htmlFor="edit-quantity" className="label">Quantity (units)</label>
          <input
            id="edit-quantity"
            name="quantity"
            type="number"
            min={task.done || 1}
            required
            defaultValue={task.quantity}
            className="field mt-1"
          />
        </div>
        <div>
          <label htmlFor="edit-department" className="label">Department</label>
          <select id="edit-department" name="department_id" required defaultValue={task.department_id} className="field mt-1">
            {departments?.filter((d) => d.is_assignable).map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="edit-priority" className="label">Priority</label>
          <select id="edit-priority" name="priority" defaultValue={String(task.priority)} className="field mt-1">
            {[1, 2, 3, 4, 5].map((p) => (
              <option key={p} value={p}>{p}{p === 1 ? ' (highest)' : ''}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="edit-start" className="label">Planned start</label>
          <input id="edit-start" name="planned_start" type="date" defaultValue={task.planned_start ?? ''} className="field mt-1" />
        </div>
        <div>
          <label htmlFor="edit-end" className="label">Planned end</label>
          <input id="edit-end" name="planned_end" type="date" defaultValue={task.planned_end ?? ''} className="field mt-1" />
        </div>
      </div>

      {error && (
        <p className="mx-4 mb-3 flex items-start gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          <Icon name="alert" size={14} className="mt-0.5 shrink-0" /> {error}
        </p>
      )}

      <div className="flex items-center gap-2 border-t border-stone-100 bg-stone-50/60 px-4 py-3">
        <button type="submit" disabled={update.isPending} className="btn btn-primary">
          {update.isPending ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={() => setEditing(false)} className="btn btn-ghost">
          Cancel
        </button>
      </div>
    </form>
  )
}
