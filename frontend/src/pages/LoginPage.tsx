import { useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import { Icon } from '../components/icons'
import { ROLE_LABELS, ROLE_ORDER, roleProfile } from '../lib/roles'
import type { UserRole } from '../lib/types'

const FEATURES: { icon: 'target' | 'trending' | 'bell' | 'alert' | 'insights' | 'shield'; title: string; body: string }[] = [
  { icon: 'target', title: 'Assign work', body: 'Tasks go to departments with a target quantity.' },
  { icon: 'trending', title: 'Track progress', body: 'Reported units roll up against the target.' },
  { icon: 'bell', title: 'Reminders', body: 'Nudges keep running until the work is done.' },
  { icon: 'alert', title: 'Escalation', body: 'Overdue tasks climb the chain automatically.' },
  { icon: 'insights', title: 'Insights', body: 'Forecasts and department workload at a glance.' },
  { icon: 'shield', title: 'Roles & approval', body: 'Admins approve accounts and set access levels.' },
]

const FLOW = ['Create account', 'Confirm email', 'Admin approves', 'Sign in', 'Get tasks & alerts']

type Mode = 'signin' | 'signup'

export function LoginPage() {
  const { state } = useLocation()
  const destination = /^\/(import-plan|reports|tasks)\/?$/i.exec(state?.from ?? '')?.[0] ?? '/'
  const redirectTo = new URL(destination, window.location.origin).href
  const { session, loading } = useAuth()
  const [mode, setMode] = useState<Mode>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [activeRole, setActiveRole] = useState<UserRole>('ppc')

  if (loading) return null
  if (session) return <Navigate to={destination} replace />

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
      options: { emailRedirectTo: redirectTo },
    })
    if (error) setMessage({ kind: 'err', text: error.message })
    else setMessage({ kind: 'ok', text: 'Magic link sent. Check your inbox.' })
    setBusy(false)
  }

  async function onGoogle() {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo },
    })
    if (error) setMessage({ kind: 'err', text: error.message })
  }

  const role = roleProfile(activeRole)

  return (
    <div className="grid min-h-[100dvh] bg-paper lg:grid-cols-[1.15fr_1fr]">
      {/* brand panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-stone-950 p-10 text-white lg:flex xl:p-12">
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-[0.07]" aria-hidden="true" />
        <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-brand-500/25 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-40 -left-20 h-96 w-96 rounded-full bg-violet-600/20 blur-3xl" aria-hidden="true" />
        <span className="pointer-events-none absolute -bottom-10 right-2 select-none text-[140px] font-bold leading-none tracking-tighter text-white/[0.04]" aria-hidden="true">
          ATLAS
        </span>

        <div className="animate-rise relative z-10 flex items-center gap-3">
          <img src="/atlas-logo.jpeg" alt="" className="h-10 w-10 rounded-xl object-cover ring-1 ring-white/25" />
          <div>
            <p className="text-sm font-semibold leading-tight tracking-tight">Atlas Tasks</p>
            <p className="text-[11px] leading-tight text-white/50">Production control</p>
          </div>
        </div>

        <div className="animate-rise delay-1 relative z-10 max-w-lg">
          <h2 className="text-[34px] font-semibold leading-[1.1] tracking-tight">
            Plan the floor.<br />
            Track every piece.<br />
            <span className="bg-gradient-to-r from-brand-300 to-brand-500 bg-clip-text text-transparent">Close every task.</span>
          </h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-white/60">
            Production planning assigns work to departments, and reminders keep running until the
            reported quantity matches the target.
          </p>
        </div>

        <ul className="animate-rise delay-2 relative z-10 grid max-w-xl grid-cols-2 gap-2">
          {FEATURES.map((f) => (
            <li
              key={f.title}
              className="group rounded-xl border border-white/10 bg-white/[0.04] p-3 backdrop-blur-sm transition hover:border-white/20 hover:bg-white/[0.07]"
            >
              <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Icon name={f.icon} size={13} className="text-brand-400" />
                {f.title}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-white/50">{f.body}</p>
            </li>
          ))}
        </ul>

        {/* role explorer */}
        <div className="animate-rise delay-3 relative z-10 max-w-xl">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-white/40">Who does what</p>
          <div className="flex flex-wrap gap-1.5">
            {ROLE_ORDER.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setActiveRole(r)}
                aria-pressed={activeRole === r}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  activeRole === r
                    ? 'bg-white text-stone-900'
                    : 'bg-white/[0.06] text-white/70 ring-1 ring-white/10 hover:bg-white/10 hover:text-white'
                }`}
              >
                {ROLE_LABELS[r]}
              </button>
            ))}
          </div>
          <div className="mt-2.5 rounded-xl border border-white/10 bg-white/[0.04] p-3 backdrop-blur-sm">
            <p className="text-xs font-semibold text-white">{role.tagline}</p>
            <p className="mt-1 text-[11px] leading-relaxed text-white/55">{role.purpose}</p>
            <ul className="mt-2 grid gap-1 sm:grid-cols-2">
              {role.duties.slice(0, 4).map((d) => (
                <li key={d.title} className="flex items-start gap-1.5 text-[11px] text-white/60">
                  <Icon name="check" size={11} className="mt-0.5 shrink-0 text-brand-400" />
                  {d.title}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* form panel */}
      <div className="flex flex-col items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <img src="/atlas-logo.jpeg" alt="" className="h-10 w-10 rounded-xl object-cover ring-1 ring-stone-200" />
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-stone-400">Atlas</p>
              <h1 className="text-lg font-semibold leading-tight tracking-tight text-stone-900">Task management</h1>
            </div>
          </div>

          <h1 className="hidden text-2xl font-semibold tracking-tight text-stone-900 lg:block">
            {mode === 'signin' ? 'Welcome back' : 'Create your account'}
          </h1>
          <p className="mt-1 hidden text-sm text-stone-500 lg:block">
            {mode === 'signin' ? 'Sign in to see your tasks and alerts.' : 'Use your Atlas mail id. An admin approves new accounts.'}
          </p>

          <div className="mb-5 mt-6 grid grid-cols-2 rounded-xl bg-stone-100 p-1 text-sm font-medium">
            {(['signin', 'signup'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => switchMode(m)}
                className={`rounded-lg px-3 py-1.5 transition ${
                  mode === m ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'
                }`}
              >
                {m === 'signin' ? 'Sign in' : 'Create account'}
              </button>
            ))}
          </div>

          <form onSubmit={onPassword} className="card p-5">
            <div className="mb-5 h-1 w-full rounded-full bg-gradient-to-r from-brand-400 via-brand-600 to-brand-800" />

            <label htmlFor="email" className="label">Work email</label>
            <div className="relative mt-1">
              <Icon name="mail" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@atlas.com"
                className="field pl-9"
              />
            </div>

            <label htmlFor="password" className="label mt-4">Password</label>
            <div className="relative mt-1">
              <Icon name="lock" size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                aria-describedby={mode === 'signup' ? 'password-rule' : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="field pl-9 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
              >
                <Icon name={showPassword ? 'x' : 'check'} size={14} />
              </button>
            </div>
            {mode === 'signup' && (
              <p id="password-rule" className="mt-1.5 text-[11px] text-stone-500">
                At least 8 characters, with upper and lower case letters and a number.
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="btn btn-primary sheen mt-5 w-full py-2.5"
            >
              {busy ? 'Working…' : mode === 'signin' ? 'Sign in' : 'Create account'}
              {!busy && <Icon name="arrowRight" size={15} />}
            </button>

            {message && (
              <p
                role={message.kind === 'ok' ? 'status' : 'alert'}
                className={`mt-3 flex items-start gap-1.5 rounded-lg px-3 py-2 text-sm ${
                  message.kind === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                }`}
              >
                <Icon name={message.kind === 'ok' ? 'checkCircle' : 'alert'} size={14} className="mt-0.5 shrink-0" />
                {message.text}
              </p>
            )}

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-stone-200" />
              <span className="text-[11px] uppercase tracking-wide text-stone-400">or</span>
              <div className="h-px flex-1 bg-stone-200" />
            </div>

            <div className="grid gap-2">
              <button type="button" onClick={onMagicLink} disabled={busy} className="btn btn-ghost w-full">
                <Icon name="mail" size={15} /> Email me a magic link
              </button>
              <button type="button" onClick={onGoogle} className="btn btn-ghost w-full">
                <span className="grid h-4 w-4 place-items-center rounded-full bg-stone-900 text-[9px] font-bold text-white">G</span>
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
