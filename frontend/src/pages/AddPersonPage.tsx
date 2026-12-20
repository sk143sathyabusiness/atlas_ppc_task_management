import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useDepartments } from '../hooks/useDepartments'
import { useProfile } from '../hooks/useProfile'
import { useMyPermissions } from '../hooks/usePermissions'
import { useAddUser } from '../hooks/useProfiles'
import { assignableRoles, ROLE_LABELS, ROLE_PROFILES } from '../lib/roles'
import { checkEmail, roleDepartmentConflict, standardEmail } from '../lib/emailStandard'
import type { UserRole } from '../lib/types'
import { Icon } from '../components/icons'
import { PageHeader } from '../components/ui'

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
    const password = String(fd.get('password') ?? '')
    const confirm = String(fd.get('password_confirm') ?? '')
    if (password && password !== confirm) {
      setMessage({ kind: 'err', text: 'Passwords do not match.' })
      return
    }
    try {
      const result = await add.mutateAsync({
        email,
        role: effectiveRole as UserRole,
        department_id: effectiveDeptId || null,
        full_name: name.trim() || undefined,
        password: password || undefined,
      })
      const pendingNote = (result as { status?: string } | undefined)?.status === 'pending' ? ' — waiting for approval' : ''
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
      <div className="mx-auto max-w-xl">
        <PageHeader icon="users" title="Add person" description="You do not have the “Add people” right." />
        <Link to="/" className="btn btn-ghost">← Back to dashboard</Link>
      </div>
    )
  }

  const selectedProfile = ROLE_PROFILES[effectiveRole as UserRole] ?? ROLE_PROFILES.member

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        icon="users"
        eyebrow="People"
        title="Add a person"
        description="Creates the account directly — no invite email is sent. With a password they can sign in right away; without one they use a magic link or Google."
        actions={
          <Link to="/people" className="btn btn-ghost">
            <Icon name="chevronLeft" size={14} /> Back to people
          </Link>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_17rem]">
        <form onSubmit={onSubmit} className="card animate-rise overflow-hidden">
          <div className="flex items-center gap-2 border-b border-stone-100 bg-stone-50/60 px-4 py-2.5">
            <Icon name="user" size={15} className="text-brand-600" />
            <h2 className="text-sm font-semibold text-stone-900">Identity</h2>
          </div>
          <div className="space-y-3 p-4">
            <div>
              <label htmlFor="add-name" className="label">Full name</label>
              <input
                id="add-name"
                name="full_name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ramesh Kumar"
                className="field mt-1"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="add-role" className="label">Role</label>
                <select id="add-role" name="role" value={effectiveRole} onChange={(e) => setRole(e.target.value)} className="field mt-1">
                  {roles.map((r) => (
                    <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="add-dept" className="label">Department</label>
                {me?.role === 'hod' ? (
                  <select id="add-dept" name="department_id" className="field mt-1" disabled value={me.department_id ?? ''}>
                    <option value={me.department_id ?? ''}>
                      {departments?.find((d) => d.id === me.department_id)?.name ?? 'Your department'}
                    </option>
                  </select>
                ) : (
                  <select id="add-dept" name="department_id" value={deptId} onChange={(e) => setDeptId(e.target.value)} className="field mt-1">
                    <option value="">None</option>
                    {departments?.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="add-email" className="label">Email</label>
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
                className={`field mt-1 ${
                  email && check && !check.ok ? 'border-amber-300' : email && check?.ok ? 'border-emerald-300' : ''
                }`}
              />
              {email && check && !check.ok && (
                <p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-amber-700">
                  <Icon name="alert" size={12} />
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
                        className="font-semibold underline"
                      >
                        {check.suggestion}
                      </button>
                      .
                    </>
                  )}
                </p>
              )}
              {email && check?.ok && (
                <p className="mt-1 flex items-center gap-1 text-xs text-emerald-700">
                  <Icon name="checkCircle" size={12} /> Matches the Atlas mail standard.
                </p>
              )}
              {conflict && (
                <p className="mt-1 flex items-center gap-1 text-xs text-rose-600">
                  <Icon name="alert" size={12} /> {conflict}
                </p>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="add-password" className="label">Password</label>
                <input
                  id="add-password"
                  name="password"
                  type="password"
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Optional — empty = magic link"
                  className="field mt-1"
                />
              </div>
              <div>
                <label htmlFor="add-password-confirm" className="label">Confirm password</label>
                <input
                  id="add-password-confirm"
                  name="password_confirm"
                  type="password"
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Repeat the password"
                  className="field mt-1"
                />
              </div>
            </div>

            {message && (
              <p
                className={`flex items-start gap-1.5 rounded-lg px-3 py-2 text-sm ${
                  message.kind === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                }`}
              >
                <Icon name={message.kind === 'ok' ? 'checkCircle' : 'alert'} size={14} className="mt-0.5 shrink-0" />
                {message.text}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 border-t border-stone-100 bg-stone-50/60 px-4 py-3">
            <button type="submit" disabled={add.isPending || !canSubmit} className="btn btn-primary">
              {add.isPending ? 'Adding…' : 'Add person'}
            </button>
            <p className="ml-auto hidden text-[11px] text-stone-400 sm:block">
              {has('users.approve') ? 'Approved immediately.' : 'Waits for approval.'}
            </p>
          </div>
        </form>

        <aside className="space-y-4">
          <div className={`card animate-rise delay-1 overflow-hidden`}>
            <div className={`bg-gradient-to-br p-4 text-white ${selectedProfile.accent}`}>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/70">What this role means</p>
              <p className="mt-0.5 text-sm font-semibold">{ROLE_LABELS[effectiveRole as UserRole]}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-white/80">{selectedProfile.tagline}</p>
            </div>
            <ul className="space-y-2 p-3">
              {selectedProfile.duties.slice(0, 4).map((d) => (
                <li key={d.title} className="flex items-start gap-2 text-xs text-stone-600">
                  <Icon name="check" size={12} className="mt-0.5 shrink-0 text-emerald-600" />
                  <span><span className="font-medium text-stone-800">{d.title}.</span> {d.detail}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="card animate-rise delay-2 p-4">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold text-stone-900">
              <Icon name="mail" size={13} className="text-stone-400" /> Mail standard
            </h2>
            <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-stone-600">
              <li><span className="font-mono text-stone-800">@atlas.com</span> only.</li>
              <li>PPC department: <span className="font-mono text-stone-800">name_ppc@atlas.com</span>.</li>
              <li>Other departments: <span className="font-mono text-stone-800">name_&lt;dept&gt;_&lt;code&gt;@atlas.com</span>.</li>
              <li className="text-stone-400">e.g. saravanan_cutting_a3@atlas.com</li>
            </ul>
            {me?.role === 'hod' && (
              <p className="mt-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-800">
                As a department head you add members to your own department only.
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  )
}
