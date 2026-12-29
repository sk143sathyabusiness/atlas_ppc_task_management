import { useState, type FormEvent } from 'react'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import { Icon } from '../components/icons'
import { Avatar, PageHeader } from '../components/ui'
import { initialsOf, ROLE_LABELS, roleProfile } from '../lib/roles'
import { useProfile } from '../hooks/useProfile'

function strength(pw: string): { score: number; label: string; tone: string } {
  let score = 0
  if (pw.length >= 8) score++
  if (pw.length >= 12) score++
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++
  if (/\d/.test(pw)) score++
  if (/[^A-Za-z0-9]/.test(pw)) score++
  if (score <= 2) return { score, label: 'Weak', tone: 'bg-rose-500' }
  if (score === 3) return { score, label: 'Fair', tone: 'bg-amber-500' }
  if (score === 4) return { score, label: 'Good', tone: 'bg-brand-500' }
  return { score, label: 'Strong', tone: 'bg-emerald-500' }
}

export function AccountPage() {
  const { session } = useAuth()
  const { data: me } = useProfile()
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const role = roleProfile(me?.role)
  const strengthInfo = strength(password)
  const mismatch = confirm.length > 0 && password !== confirm

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMessage(null)
    const form = e.currentTarget
    if (
      password.length < 8 ||
      !/[a-z]/.test(password) ||
      !/[A-Z]/.test(password) ||
      !/\d/.test(password)
    ) {
      setMessage({
        kind: 'err',
        text: 'Password must be at least 8 characters with upper and lower case letters and a number.',
      })
      return
    }
    if (password !== confirm) {
      setMessage({ kind: 'err', text: 'Passwords do not match.' })
      return
    }
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    if (!error) {
      // Record who changed it; admins and master admins get notified.
      await supabase.rpc('record_password_change')
    }
    setBusy(false)
    if (error) {
      setMessage({ kind: 'err', text: error.message })
    } else {
      setMessage({ kind: 'ok', text: 'Password updated.' })
      form.reset()
      setPassword('')
      setConfirm('')
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        icon="settings"
        eyebrow="Your account"
        title="Account & security"
        description="Your identity in Atlas, and the password you sign in with."
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_18rem]">
        <form onSubmit={onSubmit} className="card animate-rise overflow-hidden">
          <div className="flex items-center gap-2 border-b border-stone-100 px-4 py-2.5">
            <Icon name="lock" size={15} className="text-stone-400" />
            <h2 className="text-sm font-semibold text-stone-900">Change password</h2>
            <span className="ml-auto text-[11px] text-stone-400">8+ chars, upper, lower, number</span>
          </div>
          <div className="space-y-3 p-4">
            <div>
              <label htmlFor="account-password" className="label">New password</label>
              <input
                id="account-password"
                name="password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="field mt-1"
              />
              {password.length > 0 && (
                <div className="mt-2 flex items-center gap-2">
                  <div className="flex flex-1 gap-1">
                    {[1, 2, 3, 4, 5].map((i) => (
                      <span
                        key={i}
                        className={`h-1 flex-1 rounded-full transition ${i <= strengthInfo.score ? strengthInfo.tone : 'bg-stone-200'}`}
                      />
                    ))}
                  </div>
                  <span className="w-12 shrink-0 text-right text-[11px] font-medium text-stone-500">{strengthInfo.label}</span>
                </div>
              )}
            </div>
            <div>
              <label htmlFor="account-confirm" className="label">Confirm new password</label>
              <input
                id="account-confirm"
                name="confirm"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className={`field mt-1 ${mismatch ? 'border-rose-300 focus:border-rose-400 focus:ring-rose-200' : ''}`}
              />
              {mismatch && <p className="mt-1 text-[11px] text-rose-600">Passwords do not match.</p>}
            </div>
            <button type="submit" disabled={busy} className="btn btn-primary">
              {busy ? 'Saving…' : 'Update password'}
            </button>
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
        </form>

        <aside className="space-y-4">
          <div className={`card animate-rise delay-1 overflow-hidden`}>
            <div className={`bg-gradient-to-br p-4 text-white ${role.accent}`}>
              <Avatar initials={initialsOf(me?.full_name, me?.email)} seed={me?.id} size="lg" ring />
              <p className="mt-2 text-sm font-semibold leading-tight">{me?.full_name ?? 'Your account'}</p>
              <p className="truncate text-[11px] text-white/75">{session?.user.email}</p>
            </div>
            <dl className="divide-y divide-stone-100 text-sm">
              <div className="flex items-center justify-between px-4 py-2.5">
                <dt className="text-stone-500">Role</dt>
                <dd className="font-medium text-stone-900">{ROLE_LABELS[me?.role ?? 'member']}</dd>
              </div>
              <div className="flex items-center justify-between px-4 py-2.5">
                <dt className="text-stone-500">Status</dt>
                <dd className="font-medium text-emerald-700">Approved</dd>
              </div>
              <div className="flex items-center justify-between px-4 py-2.5">
                <dt className="text-stone-500">Member since</dt>
                <dd className="tabular-nums text-stone-700">
                  {me?.created_at ? new Date(me.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : '—'}
                </dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>
    </div>
  )
}
