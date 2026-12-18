import { useState, type FormEvent } from 'react'
import { useDepartments } from '../../hooks/useDepartments'
import { useDeleteUser, useAddUser, useProfiles, useUpdateProfile } from '../../hooks/useProfiles'
import { useProfile } from '../../hooks/useProfile'
import { useMyPermissions } from '../../hooks/usePermissions'
import { assignableRoles, ROLE_BADGES, ROLE_LABELS } from '../../lib/roles'
import type { ProfileStatus, UserRole } from '../../lib/types'

const input =
  'mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 transition focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20'

const statusBadge: Record<ProfileStatus, string> = {
  pending: 'bg-brand-100 text-brand-800',
  approved: 'bg-emerald-100 text-emerald-800',
  suspended: 'bg-red-100 text-red-700',
}

export function UsersPage() {
  const { data: me } = useProfile()
  const { has } = useMyPermissions()
  const { data: profiles, isLoading } = useProfiles()
  const { data: departments } = useDepartments()
  const addUser = useAddUser()
  const update = useUpdateProfile()
  const remove = useDeleteUser()
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const roles = me ? assignableRoles(me.role) : []

  async function onAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMessage(null)
    const form = e.currentTarget
    const fd = new FormData(form)
    try {
      const result = await addUser.mutateAsync({
        email: String(fd.get('email')),
        role: String(fd.get('role')) as UserRole,
        department_id: (fd.get('department_id') as string) || null,
        full_name: String(fd.get('full_name') ?? '').trim() || undefined,
      })
      const pendingNote = (result as { status?: string } | undefined)?.status === 'pending' ? ' - waiting for approval' : ''
      setMessage({ kind: 'ok', text: `Added ${fd.get('email')}${pendingNote}` })
      form.reset()
    } catch (err) {
      setMessage({ kind: 'err', text: err instanceof Error ? err.message : 'Could not add person' })
    }
  }

  const pending = profiles?.filter((p) => p.status === 'pending') ?? []

  return (
    <div className="max-w-5xl">
      <h1 className="mb-1 text-xl font-semibold tracking-tight">Users & roles</h1>
      <p className="mb-6 text-sm text-stone-500">
        Add people, approve new accounts and set roles. You can assign: {roles.map((r) => ROLE_LABELS[r]).join(', ') || 'nothing'}.
      </p>

      {has('users.add') && (
      <form onSubmit={onAdd} className="mb-6 grid gap-3 rounded-lg border border-stone-200 bg-white p-5 shadow-sm sm:grid-cols-2 lg:grid-cols-[1fr_1fr_10rem_12rem_auto]">
        <div>
          <label htmlFor="invite-name" className="block text-sm font-medium text-stone-800">Full name</label>
          <input id="invite-name" name="full_name" placeholder="Ramesh Kumar" className={input} />
        </div>
        <div>
          <label htmlFor="invite-email" className="block text-sm font-medium text-stone-800">Email</label>
          <input id="invite-email" name="email" type="email" required placeholder="name@factory.com" className={input} />
        </div>
        <div>
          <label htmlFor="invite-role" className="block text-sm font-medium text-stone-800">Role</label>
          <select id="invite-role" name="role" defaultValue={roles[0] ?? 'member'} className={input}>
            {roles.map((r) => (
              <option key={r} value={r}>{ROLE_LABELS[r]}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="invite-dept" className="block text-sm font-medium text-stone-800">Department</label>
          {me?.role === 'hod' ? (
            <select id="invite-dept" name="department_id" className={input} disabled defaultValue={me.department_id ?? ''}>
              <option value={me.department_id ?? ''}>{departments?.find((d) => d.id === me.department_id)?.name ?? 'Your department'}</option>
            </select>
          ) : (
            <select id="invite-dept" name="department_id" className={input}>
              <option value="">None</option>
              {departments?.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          )}
        </div>
        <div className="flex items-end">
          <button
            type="submit"
            disabled={addUser.isPending || roles.length === 0}
            className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-800 active:scale-[0.98] disabled:opacity-60"
          >
            {addUser.isPending ? 'Adding…' : 'Add person'}
          </button>
        </div>
      </form>
      )}
      {has('users.add') && (
        <p className="mb-6 text-xs text-stone-500">
          {has('users.approve')
            ? 'People you add are approved immediately because you can approve accounts.'
            : 'People you add wait for approval by an admin or management before they can sign in.'}
          {' '}They sign in with a magic link or Google.
          {me?.role === 'hod' && ' As a department head you add members to your own department only.'}
        </p>
      )}

      {message && (
        <p className={`mb-4 text-sm ${message.kind === 'ok' ? 'text-emerald-700' : 'text-red-600'}`}>{message.text}</p>
      )}

      {pending.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">Waiting for approval ({pending.length})</h2>
          <ul className="divide-y divide-stone-200 rounded-lg border border-brand-200 bg-brand-50/40">
            {pending.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-stone-900">{p.full_name ?? p.email}</p>
                  <p className="text-xs text-stone-500">{p.email}</p>
                </div>
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <select
                    value={p.role}
                    onChange={(e) => update.mutate({ id: p.id, role: e.target.value as UserRole })}
                    className="rounded-lg border border-stone-300 px-2 py-1 text-sm"
                    aria-label={`Role for ${p.email}`}
                    disabled={!has('users.role') || (!roles.includes(p.role) && !roles.length)}
                  >
                    {[...new Set([p.role, ...roles])].map((r) => (
                      <option key={r} value={r} disabled={!roles.includes(r)}>{ROLE_LABELS[r]}</option>
                    ))}
                  </select>
                  {has('users.approve') && (
                    <>
                      <button
                        type="button"
                        onClick={() => update.mutate({ id: p.id, status: 'approved' })}
                        className="rounded-lg bg-stone-900 px-3 py-1 text-sm text-white transition hover:bg-stone-800"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => update.mutate({ id: p.id, status: 'suspended' })}
                        className="rounded-lg border border-red-200 px-3 py-1 text-sm text-red-600 hover:bg-red-50"
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {isLoading ? (
        <div className="h-24 animate-pulse rounded-lg bg-stone-100" />
      ) : (
        <div className="overflow-hidden rounded-lg border border-stone-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Department</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {profiles?.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-stone-900">{p.full_name ?? '—'}</div>
                    <div className="text-xs text-stone-500">{p.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={p.role}
                      onChange={(e) => update.mutate({ id: p.id, role: e.target.value as UserRole })}
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${ROLE_BADGES[p.role]}`}
                      aria-label={`Role for ${p.email}`}
                      disabled={p.id === me?.id || !has('users.role')}
                    >
                      {[...new Set<UserRole>([p.role, ...roles])].map((r) => (
                        <option key={r} value={r} disabled={!roles.includes(r)}>{ROLE_LABELS[r]}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={p.department_id ?? ''}
                      onChange={(e) => update.mutate({ id: p.id, department_id: e.target.value || null })}
                      className="rounded-lg border border-stone-300 px-2 py-1 text-sm text-stone-700"
                      aria-label={`Department for ${p.email}`}
                      disabled={!has('users.approve')}
                    >
                      <option value="">None</option>
                      {departments?.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusBadge[p.status]}`}>
                        {p.status}
                      </span>
                      {has('users.approve') && p.status !== 'approved' && (
                        <button type="button" onClick={() => update.mutate({ id: p.id, status: 'approved' })} className="text-xs text-emerald-700 hover:underline">
                          approve
                        </button>
                      )}
                      {has('users.approve') && p.status === 'approved' && p.id !== me?.id && (
                        <button type="button" onClick={() => update.mutate({ id: p.id, status: 'suspended' })} className="text-xs text-red-600 hover:underline">
                          suspend
                        </button>
                      )}
                      {has('users.remove') && p.id !== me?.id && (
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Remove ${p.email} permanently?`)) remove.mutate(p.id)
                          }}
                          className="text-xs text-red-600 hover:underline"
                        >
                          remove
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
