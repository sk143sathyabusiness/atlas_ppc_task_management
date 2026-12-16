import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'

const input =
  'mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 transition focus:border-amber-500 focus:outline-none focus:ring-2 focus:ring-amber-500/20'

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
    <div className="grid min-h-[100dvh] bg-zinc-50 lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-zinc-900 p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <img src="/atlas-logo.jpeg" alt="" className="h-9 w-9 rounded-lg object-cover ring-1 ring-white/20" />
          <span className="text-sm font-semibold tracking-tight">Atlas <span className="text-zinc-400">Tasks</span></span>
        </div>
        <div>
          <h2 className="max-w-md text-3xl font-semibold leading-tight tracking-tight">
            Plan the floor. Track every piece. Close every task.
          </h2>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-zinc-400">
            Production planning assigns work to departments, and reminders keep running until the
            reported quantity matches the target.
          </p>
        </div>
        <p className="text-xs text-zinc-500">PPC · Management · Department heads · Members</p>
      </div>

      <div className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-2 lg:hidden">
            <img src="/atlas-logo.jpeg" alt="" className="h-8 w-8 rounded-lg object-cover ring-1 ring-zinc-200" />
            <div>
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-zinc-500">Atlas</p>
              <h1 className="text-xl font-semibold tracking-tight text-zinc-900">Task management</h1>
            </div>
          </div>

          <div className="mb-6 grid grid-cols-2 rounded-lg bg-zinc-100 p-1 text-sm font-medium">
            {(['signin', 'signup'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => switchMode(m)}
                className={`rounded-md px-3 py-1.5 transition ${
                  mode === m ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800'
                }`}
              >
                {m === 'signin' ? 'Sign in' : 'Create account'}
              </button>
            ))}
          </div>

          <form onSubmit={onPassword} className="rounded-lg border border-zinc-200 bg-white p-6 shadow-sm">
            <label htmlFor="email" className="block text-sm font-medium text-zinc-800">Work email</label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@factory.com"
              className={input}
            />

            <label htmlFor="password" className="mt-4 block text-sm font-medium text-zinc-800">Password</label>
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
              className="mt-5 w-full rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white transition hover:bg-zinc-800 active:scale-[0.98] disabled:opacity-60"
            >
              {busy ? 'Working…' : mode === 'signin' ? 'Sign in' : 'Create account'}
            </button>

            {message && (
              <p className={`mt-3 text-sm ${message.kind === 'ok' ? 'text-emerald-700' : 'text-red-600'}`}>
                {message.text}
              </p>
            )}

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-zinc-200" />
              <span className="text-xs uppercase tracking-wide text-zinc-400">or</span>
              <div className="h-px flex-1 bg-zinc-200" />
            </div>

            <div className="grid gap-2">
              <button
                type="button"
                onClick={onMagicLink}
                disabled={busy}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-800 transition hover:bg-zinc-50 active:scale-[0.98] disabled:opacity-60"
              >
                Email me a magic link
              </button>
              <button
                type="button"
                onClick={onGoogle}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-800 transition hover:bg-zinc-50 active:scale-[0.98]"
              >
                Continue with Google
              </button>
            </div>
          </form>

          <p className="mt-4 text-center text-xs text-zinc-500">
            New accounts need approval by an administrator before they can see tasks.
          </p>
        </div>
      </div>
    </div>
  )
}
