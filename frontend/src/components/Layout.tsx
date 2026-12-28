import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useProfile } from '../hooks/useProfile'
import { subscribeLive } from '../production/liveStore'
import { useMyPermissions } from '../hooks/usePermissions'
import { useTasks } from '../hooks/useTasks'
import { useDailyPopup } from '../hooks/useDailyPopup'
import { useRealtimeNotifications, useRealtimeTasks } from '../lib/realtimeNotifications'
import { supabase } from '../lib/supabase'
import { NotificationBell } from './NotificationBell'
import { DailyPopup } from './DailyPopup'
import { Icon } from './icons'
import { Avatar } from './ui'
import { ADMIN_NAV, visibleItems, WORKSPACE_NAV, type NavItem } from '../lib/navigation'
import { initialsOf, ROLE_LABELS, roleProfile } from '../lib/roles'

function NavRow({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        `group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition ${
          isActive
            ? 'bg-stone-900 font-medium text-white shadow-sm'
            : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
        }`
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={`grid h-6 w-6 shrink-0 place-items-center rounded-md transition ${
              isActive ? 'bg-white/15 text-white' : 'text-stone-400 group-hover:text-stone-700'
            }`}
          >
            <Icon name={item.icon} size={15} />
          </span>
          <span className="truncate">{item.label}</span>
        </>
      )}
    </NavLink>
  )
}

function SidebarBody({ onNavigate }: { onNavigate?: () => void }) {
  const { has } = useMyPermissions()
  const { data: me } = useProfile()
  const workspace = visibleItems(WORKSPACE_NAV, has)
  const admin = visibleItems(ADMIN_NAV, has)
  const role = roleProfile(me?.role)

  return (
    <div className="flex h-full flex-col">
      <div className="px-3 pb-4 pt-5">
        <Link to="/" onClick={onNavigate} className="flex items-center gap-2.5 rounded-xl p-1 transition hover:bg-stone-100">
          <img src="/atlas-logo.jpeg" alt="" className="h-9 w-9 rounded-lg object-cover ring-1 ring-stone-200" />
          <span className="min-w-0">
            <span className="block text-sm font-semibold leading-tight tracking-tight text-stone-900">Atlas Tasks</span>
            <span className="block truncate text-[11px] leading-tight text-stone-400">Production control</span>
          </span>
        </Link>
      </div>

      <nav className="scroll-thin flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        <div>
          <p className="eyebrow mb-1.5 px-2.5">Workspace</p>
          <div className="space-y-0.5">
            {workspace.map((item) => (
              <NavRow key={item.to} item={item} onNavigate={onNavigate} />
            ))}
          </div>
        </div>

        {admin.length > 0 && (
          <div>
            <p className="eyebrow mb-1.5 flex items-center gap-1.5 px-2.5">
              Admin area
              <span className="h-1 w-1 rounded-full bg-brand-500" />
            </p>
            <div className="space-y-0.5">
              {admin.map((item) => (
                <NavRow key={item.to} item={item} onNavigate={onNavigate} />
              ))}
            </div>
          </div>
        )}

        <div>
          <p className="eyebrow mb-1.5 px-2.5">You</p>
          <div className="space-y-0.5">
            <NavRow
              item={{ to: '/access', label: 'Your access', icon: 'shield', hint: 'What your role can do' }}
              onNavigate={onNavigate}
            />
            <NavRow
              item={{ to: '/account', label: 'Account', icon: 'settings', hint: 'Password and profile' }}
              onNavigate={onNavigate}
            />
          </div>
        </div>
      </nav>

      <div className="px-3 pb-3">
        <Link
          to="/access"
          onClick={onNavigate}
          className={`block overflow-hidden rounded-xl bg-gradient-to-br p-3 text-white shadow-sm transition hover:shadow-md ${role.accent}`}
        >
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/70">Your role</p>
          <p className="mt-0.5 text-sm font-semibold leading-tight">{ROLE_LABELS[me?.role ?? 'member']}</p>
          <p className="mt-1 text-[11px] leading-snug text-white/85">{role.tagline}</p>
          <span className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-white/90">
            See responsibilities <Icon name="arrowRight" size={12} />
          </span>
        </Link>
      </div>
    </div>
  )
}

/* -------------------------------------------------- Command palette */

function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { has } = useMyPermissions()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)

  const items = useMemo(() => {
    const all = [...visibleItems(WORKSPACE_NAV, has), ...visibleItems(ADMIN_NAV, has)]
    const q = query.trim().toLowerCase()
    if (!q) return all
    return all.filter((i) => i.label.toLowerCase().includes(q) || i.hint.toLowerCase().includes(q))
  }, [has, query])

  useEffect(() => {
    if (open) {
      setQuery('')
      setActive(0)
      const t = setTimeout(() => inputRef.current?.focus(), 30)
      return () => clearTimeout(t)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActive((a) => Math.min(a + 1, items.length - 1))
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActive((a) => Math.max(a - 1, 0))
      }
      if (e.key === 'Enter' && items[active]) {
        e.preventDefault()
        navigate(items[active].to)
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, items, active, navigate, onClose])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-stone-950/35 px-4 pt-[12vh] backdrop-blur-sm" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Jump to a page"
        onMouseDown={(e) => e.stopPropagation()}
        className="animate-pop w-full max-w-lg overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl"
      >
        <div className="flex items-center gap-2.5 border-b border-stone-100 px-4">
          <Icon name="search" size={17} className="text-stone-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActive(0)
            }}
            placeholder="Jump to a page…"
            className="h-12 flex-1 bg-transparent text-sm text-stone-900 outline-none placeholder:text-stone-400"
          />
          <kbd className="rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-[10px] font-medium text-stone-500">Esc</kbd>
        </div>
        <ul className="scroll-thin max-h-80 overflow-y-auto p-1.5">
          {items.length === 0 && <li className="px-3 py-8 text-center text-sm text-stone-500">Nothing matches.</li>}
          {items.map((item, i) => (
            <li key={item.to}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => {
                  navigate(item.to)
                  onClose()
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition ${
                  i === active ? 'bg-stone-900 text-white' : 'text-stone-700 hover:bg-stone-100'
                }`}
              >
                <Icon name={item.icon} size={16} className={i === active ? 'text-white/80' : 'text-stone-400'} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{item.label}</span>
                  <span className={`block truncate text-xs ${i === active ? 'text-white/65' : 'text-stone-500'}`}>
                    {item.hint}
                  </span>
                </span>
                {i === active && <Icon name="arrowRight" size={14} className="text-white/60" />}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/* -------------------------------------------------------------- Layout */

export function Layout() {
  const { data: profile } = useProfile()
  // Keep the current user's refresh alive across workspace route changes.
  useEffect(() => subscribeLive(() => {}), [])
  const { data: tasks } = useTasks()
  const incomplete = (tasks ?? []).filter((t) => t.status !== 'completed' && t.status !== 'cancelled')
  const popup = useDailyPopup(incomplete)
  useRealtimeNotifications()
  useRealtimeTasks()
  const navigate = useNavigate()
  const location = useLocation()

  const [mobileNav, setMobileNav] = useState(false)
  const [palette, setPalette] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const role = roleProfile(profile?.role)

  useEffect(() => {
    setMobileNav(false)
    setMenuOpen(false)
  }, [location.pathname])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette((p) => !p)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const late = incomplete.filter(
    (t) => t.planned_end && t.planned_end < new Date().toISOString().slice(0, 10),
  ).length

  return (
    <div className="min-h-[100dvh] bg-paper text-stone-900">
      {popup.show && <DailyPopup tasks={popup.tasks} onAcknowledge={() => void popup.acknowledge()} />}
      <CommandPalette open={palette} onClose={() => setPalette(false)} />

      {/* desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 border-r border-stone-200 bg-white/85 backdrop-blur lg:block">
        <SidebarBody />
      </aside>

      {/* mobile drawer */}
      {mobileNav && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-stone-950/40 backdrop-blur-sm" onClick={() => setMobileNav(false)} />
          <div className="animate-slide-in absolute inset-y-0 left-0 w-72 border-r border-stone-200 bg-white shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileNav(false)}
              aria-label="Close navigation"
              className="absolute right-2 top-3 rounded-lg p-2 text-stone-500 hover:bg-stone-100"
            >
              <Icon name="x" size={18} />
            </button>
            <SidebarBody onNavigate={() => setMobileNav(false)} />
          </div>
        </div>
      )}

      <div className="lg:pl-60">
        <header className="sticky top-0 z-30 border-b border-stone-200 bg-paper/85 backdrop-blur">
          <div className="flex h-14 items-center gap-2 px-4 sm:px-6">
            <button
              type="button"
              onClick={() => setMobileNav(true)}
              aria-label="Open navigation"
              className="btn btn-quiet btn-icon lg:hidden"
            >
              <Icon name="menu" size={19} />
            </button>

            <button
              type="button"
              onClick={() => setPalette(true)}
              className="hidden items-center gap-2 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-sm text-stone-400 shadow-sm transition hover:border-stone-300 hover:text-stone-600 sm:flex sm:w-64"
            >
              <Icon name="search" size={15} />
              <span className="flex-1 text-left">Search or jump to…</span>
              <kbd className="rounded border border-stone-200 bg-stone-50 px-1.5 py-0.5 text-[10px] font-medium text-stone-500">
                Ctrl K
              </kbd>
            </button>

            {late > 0 && (
              <Link
                to="/insights"
                className="chip ml-1 hidden bg-rose-50 text-rose-700 ring-1 ring-rose-200 transition hover:bg-rose-100 md:inline-flex"
              >
                <span className="h-1.5 w-1.5 animate-soft-pulse rounded-full bg-rose-500" />
                {late} late
              </Link>
            )}

            <div className="ml-auto flex items-center gap-1.5">
              <NotificationBell />
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((o) => !o)}
                  className="flex items-center gap-2 rounded-lg py-1 pl-1 pr-2 transition hover:bg-stone-100"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                >
                  <Avatar initials={initialsOf(profile?.full_name, profile?.email)} seed={profile?.id} size="sm" />
                  <span className="hidden text-left sm:block">
                    <span className="block max-w-[9rem] truncate text-xs font-medium leading-tight text-stone-900">
                      {profile?.full_name ?? profile?.email}
                    </span>
                    <span className="block text-[10px] leading-tight text-stone-500">
                      {ROLE_LABELS[profile?.role ?? 'member']}
                    </span>
                  </span>
                  <Icon name="chevronDown" size={14} className="hidden text-stone-400 sm:block" />
                </button>

                {menuOpen && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                    <div
                      role="menu"
                      className="animate-pop absolute right-0 z-20 mt-1.5 w-64 overflow-hidden rounded-xl border border-stone-200 bg-white shadow-xl"
                    >
                      <div className={`bg-gradient-to-br px-4 py-3 text-white ${role.accent}`}>
                        <p className="text-sm font-semibold leading-tight">{profile?.full_name ?? 'Your account'}</p>
                        <p className="truncate text-[11px] text-white/80">{profile?.email}</p>
                        <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold">
                          <Icon name="shield" size={10} /> {ROLE_LABELS[profile?.role ?? 'member']}
                        </span>
                      </div>
                      <div className="p-1.5">
                        {[
                          { to: '/access', label: 'Your access & responsibilities', icon: 'shield' as const },
                          { to: '/account', label: 'Account & password', icon: 'settings' as const },
                          { to: '/notifications', label: 'Notifications', icon: 'bell' as const },
                        ].map((m) => (
                          <Link
                            key={m.to}
                            to={m.to}
                            role="menuitem"
                            onClick={() => setMenuOpen(false)}
                            className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-stone-700 transition hover:bg-stone-100"
                          >
                            <Icon name={m.icon} size={15} className="text-stone-400" />
                            {m.label}
                          </Link>
                        ))}
                        <div className="my-1 h-px bg-stone-100" />
                        <button
                          type="button"
                          role="menuitem"
                          onClick={async () => {
                            await supabase.auth.signOut()
                            navigate('/login')
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-stone-700 transition hover:bg-stone-100"
                        >
                          <Icon name="logout" size={15} className="text-stone-400" />
                          Sign out
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
          <div className="h-px bg-gradient-to-r from-transparent via-brand-400/60 to-transparent" />
        </header>

        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
