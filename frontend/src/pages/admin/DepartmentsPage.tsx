import { useState, type FormEvent } from 'react'
import { useDeleteDepartment, useDepartments, useUpsertDepartment } from '../../hooks/useDepartments'
import { useMyPermissions } from '../../hooks/usePermissions'

const input =
  'mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20'

export function DepartmentsPage() {
  const { data: departments, isLoading } = useDepartments()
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

  return (
    <div className="max-w-3xl">
      <h1 className="mb-1 text-xl font-semibold tracking-tight">Departments</h1>
      <p className="mb-6 text-sm text-stone-500">Production stages and their daily capacity.</p>

      {canManage && (
        <form onSubmit={(e) => onSubmit(e)} className="mb-6 grid gap-3 rounded-lg border border-stone-200 bg-white p-5 shadow-sm sm:grid-cols-[1fr_8rem_10rem_auto]">
        <div>
          <label htmlFor="name" className="block text-sm font-medium text-stone-800">Name</label>
          <input id="name" name="name" required placeholder="Cutting" className={input} />
        </div>
        <div>
          <label htmlFor="code" className="block text-sm font-medium text-stone-800">Code</label>
          <input id="code" name="code" required placeholder="CUT" className={input} />
        </div>
        <div>
          <label htmlFor="daily_capacity_units" className="block text-sm font-medium text-stone-800">Daily capacity</label>
          <input id="daily_capacity_units" name="daily_capacity_units" type="number" min={0} defaultValue={0} className={input} />
        </div>
        <div className="flex items-end">
          <button
            type="submit"
            disabled={upsert.isPending}
            className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-800 active:scale-[0.98] disabled:opacity-60"
          >
            Add
          </button>
        </div>
      </form>
      )}

      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}

      {isLoading ? (
        <div className="h-24 animate-pulse rounded-lg bg-stone-100" />
      ) : (
        <ul className="divide-y divide-stone-200 rounded-lg border border-stone-200 bg-white">
          {departments?.length === 0 && (
            <li className="px-4 py-8 text-center text-sm text-stone-500">No departments yet.</li>
          )}
          {departments?.map((d) => (
            <li key={d.id} className="px-4 py-3">
              {editing === d.id ? (
                <form onSubmit={(e) => onSubmit(e, d.id)} className="grid gap-3 sm:grid-cols-[1fr_8rem_10rem_auto]">
                  <input name="name" defaultValue={d.name} required className={input} aria-label="Name" />
                  <input name="code" defaultValue={d.code} required className={input} aria-label="Code" />
                  <input name="daily_capacity_units" type="number" min={0} defaultValue={d.daily_capacity_units} className={input} aria-label="Daily capacity" />
                  <div className="flex items-end gap-2">
                    <button type="submit" className="rounded-lg bg-stone-900 px-3 py-2 text-sm text-white">Save</button>
                    <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-stone-300 px-3 py-2 text-sm">Cancel</button>
                  </div>
                </form>
              ) : (
                <div className="flex items-center gap-3">
                  <span className="font-medium text-stone-900">{d.name}</span>
                  <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600">{d.code}</span>
                  <span className="text-sm tabular-nums text-stone-500">{d.daily_capacity_units} units/day</span>
                  {!d.is_assignable && (
                    <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-800">
                      team only
                    </span>
                  )}
                  <div className="ml-auto flex gap-2">
                    {canManage && (
                      <>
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
                          className="rounded-lg border border-stone-300 px-3 py-1 text-sm text-stone-700 hover:bg-stone-100"
                        >
                          {d.is_assignable ? 'Make team-only' : 'Allow tasks'}
                        </button>
                        <button type="button" onClick={() => setEditing(d.id)} className="rounded-lg border border-stone-300 px-3 py-1 text-sm text-stone-700 hover:bg-stone-100">Edit</button>
                        <button
                          type="button"
                          onClick={() => remove.mutate(d.id)}
                          className="rounded-lg border border-red-200 px-3 py-1 text-sm text-red-600 hover:bg-red-50"
                        >
                          Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
