import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import { ROLE_LABELS, ROLE_ORDER } from '../lib/roles'
import type { UserRole } from '../lib/types'

const input =
  'mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-500 transition focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20'

const FEATURES: { title: string; body: string }[] = [
  { title: 'Assign work', body: 'Tasks go to departments with a target quantity.' },
  { title: 'Track progress', body: 'Reported units roll up against the target.' },
  { title: 'Reminders', body: 'Nudges keep running until the work is done.' },
  { title: 'Escalation', body: 'Overdue tasks climb the chain automatically.' },
  { title: 'Insights', body: 'Forecasts and department workload at a glance.' },
  { title: 'Roles & approval', body: 'Admins approve accounts and set access levels.' },
]

const ROLE_SUMMARY: Record<UserRole, string> = {
  master_admin: 'Full control',
  admin: 'Approves accounts',
  ppc: 'Plans & assigns',
  management: 'Oversight',
  hod: 'Leads a department',
  member: 'Works on tasks',
}

const FLOW = ['Create account', 'Confirm email', 'Admin approves', 'Sign in', 'Get tasks & alerts']

type Mode = 'signin' | 'signup'

export function LoginPage() {
  const { session, loading } = useAuth()
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  if (loading) return null
  if (session) return <Navigate to="/" replace />

  function switchMode(next: Mode) {
    setMode(next)
    setMessage(null)
    setPassword('')
  }

  async function onPassword(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    if (mode === 'signin') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) setMessage({ kind: 'err', text: error.message })
    } else {
      if (!email.trim().toLowerCase().endsWith('@atlas.com')) {
        setMessage({ kind: 'err', text: 'Please use your Atlas mail id (@atlas.com) to create an account.' })
        setBusy(false)
        return
      }
      const { error } = await supabase.auth.signUp({ email, password })
      if (error) setMessage({ kind: 'err', text: error.message })
      else setMessage({ kind: 'ok', text: 'Account created. Check your email to confirm it, then wait for approval.' })
    }
    setBusy(false)
  }

  async function onMagicLink() {
    if (!email) {
      setMessage({ kind: 'err', text: 'Enter your email first.' })
      return
    }
    setBusy(true)
    setMessage(null)
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    })
    if (error) setMessage({ kind: 'err', text: error.message })
    else setMessage({ kind: 'ok', text: 'Magic link sent. Check your inbox.' })
    setBusy(false)
  }

  async function onGoogle() {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    })
    if (error) setMessage({ kind: 'err', text: error.message })
  }

  return (
    <div className="grid min-h-[100dvh] bg-stone-50 lg:grid-cols-2">
      <div className="relative hidden max-h-[100dvh] flex-col gap-8 overflow-y-auto bg-gradient-to-br from-brand-600 via-brand-700 to-brand-900 p-10 text-white lg:flex xl:p-12">
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="animate-soft-pulse absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-300/30 blur-3xl" />
          <div className="absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-yellow-300/20 blur-3xl" />
          <div className="absolute right-10 top-1/2 h-40 w-40 rounded-full bg-brand-200/20 blur-2xl" />
          <span className="absolute -bottom-8 right-4 select-none text-[120px] font-bold leading-none tracking-tighter text-white/[0.06]">
            ATLAS
          </span>
        </div>
        <div className="animate-rise relative z-10 flex items-center gap-3">
          <img src="/atlas-logo.jpeg" alt="" className="h-9 w-9 rounded-lg object-cover ring-1 ring-white/40" />
          <span className="text-sm font-semibold tracking-tight">Atlas <span className="text-brand-100">Tasks</span></span>
        </div>

        <div className="animate-rise animate-rise-1 relative z-10">
          <h2 className="max-w-md text-3xl font-semibold leading-tight tracking-tight">
            Plan the floor. Track every piece. Close every task.
          </h2>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-brand-100">
            Production planning assigns work to departments, and reminders keep running until the
            reported quantity matches the target.
          </p>
        </div>

        <ul className="relative z-10 grid max-w-xl grid-cols-2 gap-2.5">
          {FEATURES.map((f, i) => (
            <li
              key={f.title}
              className={`animate-rise animate-rise-${Math.min(i % 3 + 1, 3)} group rounded-lg bg-brand-900/40 p-3 ring-1 ring-white/20 backdrop-blur-sm transition hover:-translate-y-0.5 hover:bg-brand-900/55 hover:ring-white/30`}
            >
              <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-300 transition group-hover:bg-yellow-300" aria-hidden="true" />
                {f.title}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-brand-100">{f.body}</p>
            </li>
          ))}
        </ul>

        <div className="animate-rise animate-rise-2 relative z-10 max-w-xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-100">Roles &amp; access</p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {ROLE_ORDER.map((r) => (
              <li
                key={r}
                className="rounded-full bg-brand-900/40 px-2.5 py-1 text-[11px] text-white ring-1 ring-white/20 transition hover:bg-brand-900/60 hover:ring-white/35"
              >
                <span className="font-semibold">{ROLE_LABELS[r]}</span>
                <span className="text-brand-100"> · {ROLE_SUMMARY[r]}</span>
              </li>
            ))}
          </ul>

          <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.16em] text-brand-100">How it works</p>
          <ol className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-2">
            {FLOW.map((step, i) => (
              <li key={step} className="flex items-center gap-1.5">
                <span className="flex items-center gap-1.5 rounded-full bg-brand-900/40 px-2.5 py-1 text-[11px] text-white ring-1 ring-white/20">
                  <span className="grid h-4 w-4 place-items-center rounded-full bg-white text-[10px] font-bold text-brand-800">
                    {i + 1}
                  </span>
                  {step}
                </span>
                {i < FLOW.length - 1 && <span className="text-brand-200" aria-hidden="true">→</span>}
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2 lg:hidden">
            <img src="/atlas-logo.jpeg" alt="" className="h-8 w-8 rounded-lg object-cover ring-1 ring-stone-200" />
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-stone-500">Atlas</p>
              <h1 className="text-xl font-semibold tracking-tight text-stone-900">Task management</h1>
            </div>
          </div>

          <div className="mb-6 grid grid-cols-2 rounded-lg bg-stone-100 p-1 text-sm font-medium">
            {(['signin', 'signup'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => switchMode(m)}
                className={`rounded-md px-3 py-1.5 transition ${
                  mode === m ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                {m === 'signin' ? 'Sign in' : 'Create account'}
              </button>
            ))}
          </div>

          <form onSubmit={onPassword} className="rounded-lg border border-stone-200 bg-white p-6 shadow-sm">
            <div className="mb-5 h-1 w-full rounded-full bg-gradient-to-r from-brand-500 via-brand-600 to-brand-800" />
            <label htmlFor="email" className="block text-sm font-medium text-stone-800">Work email</label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@factory.com"
              className={input}
            />

            <label htmlFor="password" className="mt-4 block text-sm font-medium text-stone-800">Password</label>
            <input
              id="password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className={input}
            />

            <button
              type="submit"
              disabled={busy}
              className="mt-5 w-full rounded-lg bg-stone-900 px-3 py-2 text-sm font-medium text-white transition hover:bg-stone-800 active:scale-[0.98] disabled:opacity-60"
            >
              {busy ? 'Working…' : mode === 'signin' ? 'Sign in' : 'Create account'}
            </button>

            {message && (
              <p className={`mt-3 text-sm ${message.kind === 'ok' ? 'text-emerald-700' : 'text-red-600'}`}>
                {message.text}
              </p>
            )}

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-stone-200" />
              <span className="text-xs uppercase tracking-wide text-stone-400">or</span>
              <div className="h-px flex-1 bg-stone-200" />
            </div>

            <div className="grid gap-2">
              <button
                type="button"
                onClick={onMagicLink}
                disabled={busy}
                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-800 transition hover:bg-stone-50 active:scale-[0.98] disabled:opacity-60"
              >
                Email me a magic link
              </button>
              <button
                type="button"
                onClick={onGoogle}
                className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-800 transition hover:bg-stone-50 active:scale-[0.98]"
              >
                Continue with Google
              </button>
            </div>
          </form>

          <p className="mt-4 text-center text-xs text-stone-500">
            New accounts need approval by an administrator before they can see tasks.
          </p>

          <ol className="mt-5 flex flex-wrap items-center justify-center gap-x-1 gap-y-1.5 lg:hidden">
            {FLOW.map((step, i) => (
              <li key={step} className="flex items-center gap-1">
                <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] text-stone-600">
                  <span className="font-semibold text-stone-800">{i + 1}.</span> {step}
                </span>
                {i < FLOW.length - 1 && <span className="text-stone-300" aria-hidden="true">→</span>}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  )
}
