import { useState, type FormEvent } from 'react'
import { useDepartments } from '../../hooks/useDepartments'
import { useInviteUser, useProfiles, useUpdateProfile } from '../../hooks/useProfiles'
import type { UserRole } from '../../lib/types'

const input =
  'mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20'

const roleBadge: Record<UserRole, string> = {
  ppc: 'bg-amber-100 text-amber-800',
  management: 'bg-sky-100 text-sky-800',
  member: 'bg-zinc-100 text-zinc-700',
}

export function UsersPage() {
  const { data: profiles, isLoading } = useProfiles()
  const { data: departments } = useDepartments()
  const invite = useInviteUser()
  const update = useUpdateProfile()
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  async function onInvite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMessage(null)
    const fd = new FormData(e.currentTarget)
    try {
      await invite.mutateAsync({
        email: String(fd.get('email')),
        role: String(fd.get('role')) as UserRole,
        department_id: (fd.get('department_id') as string) || null,
      })
      setMessage({ kind: 'ok', text: `Invite sent to ${fd.get('email')}` })
      e.currentTarget.reset()
    } catch (err) {
      setMessage({ kind: 'err', text: err instanceof Error ? err.message : 'Invite failed' })
    }
  }

  return (
    <div className="max-w-4xl">
      <h1 className="mb-1 text-xl font-semibold tracking-tight">Users</h1>
      <p className="mb-6 text-sm text-zinc-500">Invite people by email and set their role.</p>

      <form onSubmit={onInvite} className="mb-6 grid gap-3 rounded-lg border border-zinc-200 bg-white p-5 shadow-sm sm:grid-cols-[1fr_10rem_12rem_auto]">
        <div>
          <label htmlFor="invite-email" className="block text-sm font-medium text-zinc-800">Email</label>
          <input id="invite-email" name="email" type="email" required placeholder="name@factory.com" className={input} />
        </div>
        <div>
          <label htmlFor="invite-role" className="block text-sm font-medium text-zinc-800">Role</label>
          <select id="invite-role" name="role" defaultValue="member" className={input}>
            <option value="member">Member</option>
            <option value="management">Management</option>
            <option value="ppc">PPC</option>
          </select>
        </div>
        <div>
          <label htmlFor="invite-dept" className="block text-sm font-medium text-zinc-800">Department</label>
          <select id="invite-dept" name="department_id" className={input}>
            <option value="">None</option>
            {departments?.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>
        <div className="flex items-end">
          <button
            type="submit"
            disabled={invite.isPending}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 active:scale-[0.98] disabled:opacity-60"
          >
            {invite.isPending ? 'Sending…' : 'Invite'}
          </button>
        </div>
      </form>

      {message && (
        <p className={`mb-4 text-sm ${message.kind === 'ok' ? 'text-emerald-700' : 'text-red-600'}`}>{message.text}</p>
      )}

      {isLoading ? (
        <div className="h-24 animate-pulse rounded-lg bg-zinc-100" />
      ) : (
        <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500">
              <tr>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Department</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {profiles?.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-zinc-900">{p.full_name ?? '—'}</div>
                    <div className="text-xs text-zinc-500">{p.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={p.role}
                      onChange={(e) => update.mutate({ id: p.id, role: e.target.value as UserRole })}
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${roleBadge[p.role]}`}
                      aria-label={`Role for ${p.email}`}
                    >
                      <option value="member">Member</option>
                      <option value="management">Management</option>
                      <option value="ppc">PPC</option>
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={p.department_id ?? ''}
                      onChange={(e) => update.mutate({ id: p.id, department_id: e.target.value || null })}
                      className="rounded-lg border border-zinc-300 px-2 py-1 text-sm text-zinc-700"
                      aria-label={`Department for ${p.email}`}
                    >
                      <option value="">None</option>
                      {departments?.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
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
