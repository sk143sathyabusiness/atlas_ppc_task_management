import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useDepartments } from '../hooks/useDepartments'
import { useProfile } from '../hooks/useProfile'
import { useMyPermissions } from '../hooks/usePermissions'
import { useAddUser } from '../hooks/useProfiles'
import { assignableRoles, ROLE_LABELS } from '../lib/roles'
import { checkEmail, roleDepartmentConflict, standardEmail } from '../lib/emailStandard'
import type { UserRole } from '../lib/types'

const input =
  'mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-500 transition focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20'

export function AddPersonPage() {
  const { data: me } = useProfile()
  const { has } = useMyPermissions()
  const { data: departments } = useDepartments()
  const add = useAddUser()

  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [emailTouched, setEmailTouched] = useState(false)
  const [deptId, setDeptId] = useState('')
  const [role, setRole] = useState('')

  const roles = me ? assignableRoles(me.role) : []
  const effectiveRole = role || roles[0] || 'member'
  const effectiveDeptId = deptId || (me?.role === 'hod' ? me.department_id ?? '' : '')
  const selectedDept = departments?.find((d) => d.id === effectiveDeptId) ?? null

  const suggestion = standardEmail(name, selectedDept)
  const check = email ? checkEmail(email, selectedDept, name) : null
  const conflict = roleDepartmentConflict(effectiveRole, selectedDept)
  const canSubmit = !!email && !!check?.ok && !conflict && roles.length > 0

  // Keep the mail id in the standard while the user hasn't typed their own.
  useEffect(() => {
    if (!emailTouched && suggestion) setEmail(suggestion)
  }, [suggestion, emailTouched])

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMessage(null)
    if (!canSubmit) {
      setMessage({ kind: 'err', text: 'Please fix the mail id so it follows the standard first.' })
      return
    }
    const fd = new FormData(e.currentTarget)
    try {
      const result = await add.mutateAsync({
        email,
        role: effectiveRole as UserRole,
        department_id: effectiveDeptId || null,
        full_name: name.trim() || undefined,
        password: (String(fd.get('password') ?? '') || undefined),
      })
      const pendingNote = (result as { status?: string } | undefined)?.status === 'pending' ? ' - waiting for approval' : ''
      setMessage({ kind: 'ok', text: `Added ${email}${pendingNote}` })
      setName('')
      setEmail('')
      setEmailTouched(false)
      setDeptId('')
      setRole('')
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
          <input
            id="add-name"
            name="full_name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ramesh Kumar"
            className={input}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="add-role" className="block text-sm font-medium text-stone-800">Role</label>
            <select id="add-role" name="role" value={effectiveRole} onChange={(e) => setRole(e.target.value)} className={input}>
              {roles.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="add-dept" className="block text-sm font-medium text-stone-800">Department</label>
            {me?.role === 'hod' ? (
              <select id="add-dept" name="department_id" className={input} disabled value={me.department_id ?? ''}>
                <option value={me.department_id ?? ''}>
                  {departments?.find((d) => d.id === me.department_id)?.name ?? 'Your department'}
                </option>
              </select>
            ) : (
              <select id="add-dept" name="department_id" value={deptId} onChange={(e) => setDeptId(e.target.value)} className={input}>
                <option value="">None</option>
                {departments?.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="add-email" className="block text-sm font-medium text-stone-800">Email</label>
          <input
            id="add-email"
            name="email"
            type="email"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              setEmailTouched(true)
            }}
            placeholder="name_cutting_a3@atlas.com"
            className={input}
          />
          {email && check && !check.ok && (
            <p className="mt-1 text-xs text-amber-700">
              {check.reason}{' '}
              {check.suggestion && (
                <>
                  We suggest{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setEmail(check.suggestion!)
                      setEmailTouched(false)
                    }}
                    className="font-medium underline"
                  >
                    {check.suggestion}
                  </button>
                  .
                </>
              )}
            </p>
          )}
          {email && check?.ok && (
            <p className="mt-1 text-xs text-emerald-700">Matches the Atlas mail standard.</p>
          )}
          {conflict && <p className="mt-1 text-xs text-red-600">{conflict}</p>}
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
            disabled={add.isPending || !canSubmit}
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
        Mail standard: @atlas.com only. PPC department: <span className="font-medium">name_ppc@atlas.com</span>.
        Other departments: <span className="font-medium">name_&lt;department&gt;_&lt;code&gt;@atlas.com</span>{' '}
        (e.g. saravanan_cutting_a3@atlas.com).
      </p>
      <p className="mt-2 text-xs text-stone-500">
        {has('users.approve')
          ? 'People you add are approved immediately because you can approve accounts.'
          : 'People you add wait for approval by an admin or management before they can sign in.'}{' '}
        With a password they can sign in right away; without one they use a magic link or Google.
        {me?.role === 'hod' && ' As a department head you add members to your own department only.'}
      </p>
    </div>
  )
}
