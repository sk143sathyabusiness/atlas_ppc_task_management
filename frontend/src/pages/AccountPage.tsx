import { useState, type FormEvent } from 'react'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'

const input =
  'mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-500 transition focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20'

export function AccountPage() {
  const { session } = useAuth()
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setMessage(null)
    const form = e.currentTarget
    const fd = new FormData(form)
    const password = String(fd.get('password') ?? '')
    const confirm = String(fd.get('confirm') ?? '')
    if (password.length < 8) {
      setMessage({ kind: 'err', text: 'Password must be at least 8 characters.' })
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
    }
  }

  return (
    <div className="max-w-md">
      <h1 className="mb-1 text-xl font-semibold tracking-tight">Account</h1>
      <p className="mb-6 text-sm text-stone-500">
        Signed in as <span className="font-medium text-stone-700">{session?.user.email}</span>
      </p>

      <form onSubmit={onSubmit} className="rounded-lg border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-stone-900">Change password</h2>
        <p className="mt-0.5 text-xs text-stone-500">Use at least 8 characters.</p>
        <label htmlFor="account-password" className="mt-4 block text-sm font-medium text-stone-800">
          New password
        </label>
        <input
          id="account-password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          className={input}
        />
        <label htmlFor="account-confirm" className="mt-3 block text-sm font-medium text-stone-800">
          Confirm new password
        </label>
        <input
          id="account-confirm"
          name="confirm"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          className={input}
        />
        <button
          type="submit"
          disabled={busy}
          className="mt-4 rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-800 active:scale-[0.98] disabled:opacity-60"
        >
          {busy ? 'Saving…' : 'Update password'}
        </button>
        {message && (
          <p className={`mt-3 text-sm ${message.kind === 'ok' ? 'text-emerald-700' : 'text-red-600'}`}>{message.text}</p>
        )}
      </form>
    </div>
  )
}
