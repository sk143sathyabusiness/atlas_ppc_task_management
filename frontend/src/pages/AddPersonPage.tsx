import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useDepartments } from '../hooks/useDepartments'
import { useProfile } from '../hooks/useProfile'
import { useMyPermissions } from '../hooks/usePermissions'
import { useAddUser } from '../hooks/useProfiles'
import { assignableRoles, ROLE_LABELS } from '../lib/roles'
import type { UserRole } from '../lib/types'

const input =
  'mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-500 transition focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20'

export function AddPersonPage() {
  const { data: me } = useProfile()
  const { has } = useMyPermissions()
  const { data: departments } = useDepartments()
  const add = useAddUser()
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const roles = me ? assignableRoles(me.role) : []

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMessage(null)
    const form = e.currentTarget
    const fd = new FormData(form)
    const password = String(fd.get('password') ?? '')
    const passwordConfirm = String(fd.get('password_confirm') ?? '')
    if (password && password.length < 8) {
      setMessage({ kind: 'err', text: 'Password must be at least 8 characters.' })
      return
    }
    if (password !== passwordConfirm) {
      setMessage({ kind: 'err', text: 'Passwords do not match.' })
      return
    }
    try {
      const result = await add.mutateAsync({
        email: String(fd.get('email')),
        role: String(fd.get('role')) as UserRole,
        department_id: (fd.get('department_id') as string) || null,
        full_name: String(fd.get('full_name') ?? '').trim() || undefined,
        password: password || undefined,
      })
      const pendingNote = (result as { status?: string } | undefined)?.status === 'pending' ? ' - waiting for approval' : ''
      setMessage({ kind: 'ok', text: `Added ${fd.get('email')}${pendingNote}` })
      form.reset()
    } catch (err) {
      setMessage({ kind: 'err', text: err instanceof Error ? err.message : 'Could not add person' })
    }
  }

  if (!has('users.add')) {
    return (
      <div className="max-w-xl">
        <h1 className="mb-1 text-xl font-semibold tracking-tight">Add person</h1>
        <p className="text-sm text-stone-500">You do not have the "Add people" right.</p>
        <Link to="/" className="mt-4 inline-block text-sm text-brand-700 hover:underline">← Back to dashboard</Link>
      </div>
    )
  }

  return (
    <div className="max-w-xl">
      <div className="mb-6 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Add person</h1>
          <p className="mt-0.5 text-sm text-stone-500">Creates the account directly - no invite email is sent.</p>
        </div>
        <Link
          to="/people"
          className="shrink-0 rounded-lg border border-stone-300 px-3 py-1.5 text-sm text-stone-700 transition hover:bg-stone-100"
        >
          ← Back
        </Link>
      </div>

      <form onSubmit={onSubmit} className="grid gap-3 rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
        <div>
          <label htmlFor="add-name" className="block text-sm font-medium text-stone-800">Full name</label>
          <input id="add-name" name="full_name" placeholder="Ramesh Kumar" className={input} />
        </div>
        <div>
          <label htmlFor="add-email" className="block text-sm font-medium text-stone-800">Email</label>
          <input id="add-email" name="email" type="email" required placeholder="name@factory.com" className={input} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="add-role" className="block text-sm font-medium text-stone-800">Role</label>
            <select id="add-role" name="role" defaultValue={roles[0] ?? 'member'} className={input}>
              {roles.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="add-dept" className="block text-sm font-medium text-stone-800">Department</label>
            {me?.role === 'hod' ? (
              <select id="add-dept" name="department_id" className={input} disabled defaultValue={me.department_id ?? ''}>
                <option value={me.department_id ?? ''}>
                  {departments?.find((d) => d.id === me.department_id)?.name ?? 'Your department'}
                </option>
              </select>
            ) : (
              <select id="add-dept" name="department_id" className={input}>
                <option value="">None</option>
                {departments?.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            )}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="add-password" className="block text-sm font-medium text-stone-800">Password</label>
            <input
              id="add-password"
              name="password"
              type="password"
              minLength={8}
              autoComplete="new-password"
              placeholder="Optional - empty = magic link"
              className={input}
            />
          </div>
          <div>
            <label htmlFor="add-password-confirm" className="block text-sm font-medium text-stone-800">Confirm password</label>
            <input
              id="add-password-confirm"
              name="password_confirm"
              type="password"
              minLength={8}
              autoComplete="new-password"
              placeholder="Repeat the password"
              className={input}
            />
          </div>
        </div>
        <div>
          <button
            type="submit"
            disabled={add.isPending || roles.length === 0}
            className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-800 active:scale-[0.98] disabled:opacity-60"
          >
            {add.isPending ? 'Adding…' : 'Add person'}
          </button>
        </div>
      </form>

      {message && (
        <p className={`mt-4 text-sm ${message.kind === 'ok' ? 'text-emerald-700' : 'text-red-600'}`}>{message.text}</p>
      )}

      <p className="mt-4 text-xs text-stone-500">
        {has('users.approve')
          ? 'People you add are approved immediately because you can approve accounts.'
          : 'People you add wait for approval by an admin or management before they can sign in.'}{' '}
        With a password they can sign in right away; without one they use a magic link or Google.
        {me?.role === 'hod' && ' As a department head you add members to your own department only.'}
      </p>
    </div>
  )
}
