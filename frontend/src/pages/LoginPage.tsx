import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'

const input =
  'mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 transition focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20'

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
      <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-brand-400 via-brand-500 to-brand-700 p-12 text-white lg:flex">
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="animate-soft-pulse absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/20 blur-3xl" />
          <div className="absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-yellow-300/30 blur-3xl" />
          <div className="absolute right-10 top-1/2 h-40 w-40 rounded-full bg-brand-200/30 blur-2xl" />
        </div>
        <div className="relative z-10 flex items-center gap-3">
          <img src="/atlas-logo.jpeg" alt="" className="h-9 w-9 rounded-lg object-cover ring-1 ring-white/40" />
          <span className="text-sm font-semibold tracking-tight">Atlas <span className="text-white/70">Tasks</span></span>
        </div>
        <div className="relative z-10">
          <h2 className="max-w-md text-3xl font-semibold leading-tight tracking-tight">
            Plan the floor. Track every piece. Close every task.
          </h2>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-white/80">
            Production planning assigns work to departments, and reminders keep running until the
            reported quantity matches the target.
          </p>
        </div>
        <p className="relative z-10 text-xs text-white/70">PPC · Management · Department heads · Members</p>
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
        </div>
      </div>
    </div>
  )
}
