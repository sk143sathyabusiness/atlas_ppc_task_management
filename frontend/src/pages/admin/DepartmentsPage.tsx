import { useState, type FormEvent } from 'react'
import { useDeleteDepartment, useDepartments, useUpsertDepartment } from '../../hooks/useDepartments'
import { useMyPermissions } from '../../hooks/usePermissions'
import { useProfiles } from '../../hooks/useProfiles'
import { useTasks } from '../../hooks/useTasks'
import { Icon } from '../../components/icons'
import { PageHeader } from '../../components/ui'
import { initialsOf } from '../../lib/roles'
import { Avatar } from '../../components/ui'

export function DepartmentsPage() {
  const { data: departments, isLoading } = useDepartments()
  const { data: profiles } = useProfiles()
  const { data: tasks } = useTasks()
  const { has } = useMyPermissions()
  const canManage = has('departments.manage')
  const upsert = useUpsertDepartment()
  const remove = useDeleteDepartment()
  const [editing, setEditing] = useState<string | null>(null)
  const [error, setError] = useState('')

  async function onSubmit(e: FormEvent<HTMLFormElement>, id?: string) {
    e.preventDefault()
    setError('')
    const form = e.currentTarget
    const fd = new FormData(form)
    try {
      await upsert.mutateAsync({
        id,
        name: String(fd.get('name')),
        code: String(fd.get('code')),
        daily_capacity_units: Number(fd.get('daily_capacity_units')),
      })
      form.reset()
      setEditing(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed')
    }
  }

  const today = new Date().toISOString().slice(0, 10)

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        icon="building"
        eyebrow="Planning"
        title="Departments"
        description="Production stages and their daily capacity. Tasks are assigned to these stages."
      />

      {canManage && (
        <form
          onSubmit={(e) => onSubmit(e)}
          className="card mb-5 grid gap-3 p-4 sm:grid-cols-[1fr_8rem_9rem_auto]"
        >
          <div>
            <label htmlFor="name" className="label">Name</label>
            <input id="name" name="name" required placeholder="Cutting" className="field mt-1" />
          </div>
          <div>
            <label htmlFor="code" className="label">Code</label>
            <input id="code" name="code" required placeholder="CUT" className="field mt-1 uppercase" />
          </div>
          <div>
            <label htmlFor="daily_capacity_units" className="label">Daily capacity</label>
            <input id="daily_capacity_units" name="daily_capacity_units" type="number" min={0} defaultValue={0} className="field mt-1" />
          </div>
          <div className="flex items-end">
            <button type="submit" disabled={upsert.isPending} className="btn btn-primary">
              <Icon name="plus" size={14} /> Add
            </button>
          </div>
        </form>
      )}

      {error && (
        <p className="mb-4 flex items-center gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
          <Icon name="alert" size={14} /> {error}
        </p>
      )}

      {isLoading ? (
        <div className="skeleton h-40 rounded-2xl" />
      ) : (
        <div className="space-y-2">
          {departments?.length === 0 && (
            <div className="card px-4 py-10 text-center text-sm text-stone-500">No departments yet.</div>
          )}
          {departments?.map((d) => {
            const people = (profiles ?? []).filter((p) => p.department_id === d.id)
            const head = people.find((p) => p.role === 'hod')
            const deptTasks = (tasks ?? []).filter((t) => t.department_id === d.id && (t.status === 'pending' || t.status === 'in_progress'))
            const late = deptTasks.filter((t) => t.planned_end && t.planned_end < today).length

            if (editing === d.id) {
              return (
                <form key={d.id} onSubmit={(e) => onSubmit(e, d.id)} className="card grid gap-3 p-4 sm:grid-cols-[1fr_8rem_9rem_auto]">
                  <input name="name" defaultValue={d.name} required className="field" aria-label="Name" />
                  <input name="code" defaultValue={d.code} required className="field uppercase" aria-label="Code" />
                  <input name="daily_capacity_units" type="number" min={0} defaultValue={d.daily_capacity_units} className="field" aria-label="Daily capacity" />
                  <div className="flex items-end gap-2">
                    <button type="submit" className="btn btn-primary btn-sm">Save</button>
                    <button type="button" onClick={() => setEditing(null)} className="btn btn-ghost btn-sm">Cancel</button>
                  </div>
                </form>
              )
            }

            return (
              <div key={d.id} className="card card-lift flex flex-wrap items-center gap-3 p-3.5">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-stone-900 text-[10px] font-bold uppercase tracking-wide text-white">
                  {d.code.slice(0, 3)}
                </span>
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-semibold text-stone-900">
                    {d.name}
                    {!d.is_assignable && (
                      <span className="chip bg-violet-100 text-violet-800">team only</span>
                    )}
                  </p>
                  <p className="text-[11px] text-stone-500">
                    {d.daily_capacity_units.toLocaleString('en-IN')} units/day · {people.length} member{people.length === 1 ? '' : 's'} · {deptTasks.length} open
                    {late > 0 && <span className="font-medium text-rose-600"> · {late} late</span>}
                  </p>
                </div>

                {head && (
                  <div className="ml-2 hidden items-center gap-1.5 sm:flex">
                    <Avatar initials={initialsOf(head.full_name, head.email)} seed={head.id} size="xs" />
                    <span className="text-xs text-stone-600">{head.full_name ?? head.email}</span>
                  </div>
                )}

                {canManage && (
                  <div className="ml-auto flex gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        upsert.mutate({
                          id: d.id,
                          name: d.name,
                          code: d.code,
                          daily_capacity_units: d.daily_capacity_units,
                          is_assignable: !d.is_assignable,
                        })
                      }
                      className="btn btn-ghost btn-sm"
                    >
                      {d.is_assignable ? 'Make team-only' : 'Allow tasks'}
                    </button>
                    <button type="button" onClick={() => setEditing(d.id)} className="btn btn-ghost btn-sm">
                      <Icon name="settings" size={13} /> Edit
                    </button>
                    <button type="button" onClick={() => remove.mutate(d.id)} className="btn btn-danger btn-sm">
                      <Icon name="x" size={13} />
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
