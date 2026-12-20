import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useDepartments } from '../hooks/useDepartments'
import { useProfiles } from '../hooks/useProfiles'
import { useMyPermissions, usePermissionCatalog } from '../hooks/usePermissions'
import { useProfile } from '../hooks/useProfile'
import { Icon } from '../components/icons'
import { Avatar, PageHeader } from '../components/ui'
import { initialsOf, ROLE_LABELS, roleProfile } from '../lib/roles'
import type { Permission } from '../lib/types'

function stateOf(permission: Permission, role: string | undefined, has: (c: string) => boolean) {
  if (role === 'master_admin') return 'full' as const
  if (permission.default_roles.includes((role ?? 'member') as never)) return 'role' as const
  if (has(permission.code)) return 'granted' as const
  return 'no' as const
}

export function AccessPage() {
  const { data: me } = useProfile()
  const { data: catalog } = usePermissionCatalog()
  const { data: departments } = useDepartments()
  const { data: profiles } = useProfiles()
  const { has, isLoading } = useMyPermissions()

  const role = me?.role ?? 'member'
  const profile = roleProfile(role)
  const dept = departments?.find((d) => d.id === me?.department_id)

  const groups = useMemo(() => {
    const map = new Map<string, Permission[]>()
    for (const p of catalog ?? []) map.set(p.group_name, [...(map.get(p.group_name) ?? []), p])
    return [...map.entries()]
  }, [catalog])

  const granted = (catalog ?? []).filter((p) => stateOf(p, role, has) === 'granted')
  const mine = (catalog ?? []).filter((p) => stateOf(p, role, has) !== 'no')

  // People who can help: managers with the rights to approve or manage rights.
  const helpers = (profiles ?? [])
    .filter((p) =>
      p.id !== me?.id &&
      (['master_admin', 'admin'].includes(p.role) || p.department_id === me?.department_id),
    )
    .sort((a, b) => {
      const rank = (r: string) => (r === 'master_admin' ? 0 : r === 'admin' ? 1 : r === 'hod' ? 2 : 3)
      return rank(a.role) - rank(b.role)
    })
    .slice(0, 4)

  if (isLoading || !catalog) {
    return (
      <div className="space-y-3">
        <div className="skeleton h-28 rounded-2xl" />
        <div className="skeleton h-48 rounded-2xl" />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow="Your access"
        title="What your role lets you do"
        description="A plain-language view of your responsibilities, the rights your role carries, and the doors that are open to you."
      />

      {/* role card */}
      <div className={`animate-rise relative mb-6 overflow-hidden rounded-2xl bg-gradient-to-br p-6 text-white shadow-lg ${profile.accent}`}>
        <div className="bg-dots pointer-events-none absolute inset-0 opacity-25" aria-hidden="true" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <Avatar initials={initialsOf(me?.full_name, me?.email)} seed={me?.id} size="lg" ring />
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/70">Signed in as</p>
              <h2 className="text-xl font-semibold leading-tight tracking-tight">{me?.full_name ?? 'Member'}</h2>
              <p className="text-sm text-white/80">{me?.email}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <span className="chip bg-white/20 text-white backdrop-blur-sm">
                  <Icon name="shield" size={12} /> {ROLE_LABELS[role]}
                </span>
                {dept && (
                  <span className="chip bg-white/15 text-white backdrop-blur-sm">
                    <Icon name="building" size={12} /> {dept.name}
                  </span>
                )}
                <span className="chip bg-white/15 text-white backdrop-blur-sm">
                  <Icon name="checkCircle" size={12} /> Approved
                </span>
              </div>
            </div>
          </div>
          <Link
            to="/account"
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-sm transition hover:bg-white/25"
          >
            <Icon name="settings" size={13} /> Account settings
          </Link>
        </div>
        <p className="relative mt-4 max-w-2xl text-sm leading-relaxed text-white/90">{profile.purpose}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <div className="space-y-6">
          {/* responsibilities */}
          <section>
            <h2 className="mb-3 text-sm font-semibold tracking-tight text-stone-900">Your responsibilities</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {profile.duties.map((d, i) => (
                <div key={d.title} className={`card animate-rise delay-${Math.min(i + 1, 6)} flex gap-3 p-4`}>
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-stone-900 text-xs font-bold text-white">
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-stone-900">{d.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-stone-500">{d.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* rights */}
          <section>
            <div className="mb-3 flex items-end justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold tracking-tight text-stone-900">Rights you hold</h2>
                <p className="mt-0.5 text-xs text-stone-500">
                  {mine.length} of {catalog.length} rights · {granted.length} extra granted
                </p>
              </div>
              <div className="flex gap-2 text-[10px] font-medium text-stone-500">
                <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-stone-900" /> Role</span>
                <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-brand-500" /> Granted</span>
                <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-stone-200" /> Not yours</span>
              </div>
            </div>
            <div className="space-y-4">
              {groups.map(([group, perms]) => (
                <div key={group} className="card overflow-hidden">
                  <div className="border-b border-stone-100 bg-stone-50/60 px-4 py-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">{group}</p>
                  </div>
                  <ul className="divide-y divide-stone-100">
                    {perms.map((p) => {
                      const state = stateOf(p, role, has)
                      return (
                        <li key={p.code} className={`flex items-start gap-3 px-4 py-2.5 ${state === 'no' ? 'opacity-55' : ''}`}>
                          <span
                            className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${
                              state === 'full' || state === 'role'
                                ? 'bg-stone-900 text-white'
                                : state === 'granted'
                                  ? 'bg-brand-500 text-white'
                                  : 'bg-stone-200 text-stone-400'
                            }`}
                          >
                            <Icon name={state === 'no' ? 'x' : 'check'} size={11} strokeWidth={2.5} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-stone-900">
                              {p.label}
                              {state === 'granted' && (
                                <span className="ml-2 rounded-full bg-brand-100 px-1.5 py-0.5 text-[10px] font-semibold text-brand-800">
                                  extra grant
                                </span>
                              )}
                            </p>
                            <p className="text-xs leading-relaxed text-stone-500">{p.description}</p>
                          </div>
                          <span className="hidden shrink-0 pt-0.5 font-mono text-[10px] text-stone-400 sm:block">{p.code}</span>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside className="space-y-6">
          {/* start here */}
          <section>
            <h2 className="mb-3 text-sm font-semibold tracking-tight text-stone-900">Start here</h2>
            <div className="space-y-2">
              {profile.startHere.map((s) => (
                <Link
                  key={s.to}
                  to={s.to}
                  className="card card-lift group flex items-center gap-3 p-3.5"
                >
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
                    <Icon name="arrowRight" size={15} />
                  </span>
                  <span className="min-w-0 flex-1 text-sm font-medium text-stone-800">{s.label}</span>
                  <Icon name="chevronRight" size={14} className="text-stone-300 transition group-hover:translate-x-0.5 group-hover:text-stone-500" />
                </Link>
              ))}
            </div>
          </section>

          {/* role ladder */}
          <section>
            <h2 className="mb-3 text-sm font-semibold tracking-tight text-stone-900">Where your role sits</h2>
            <ol className="card divide-y divide-stone-100 overflow-hidden">
              {(['master_admin', 'admin', 'ppc', 'management', 'hod', 'member'] as const).map((r) => (
                <li
                  key={r}
                  className={`flex items-center gap-2.5 px-3.5 py-2 text-sm ${
                    r === role ? 'bg-stone-900 font-semibold text-white' : 'text-stone-600'
                  }`}
                >
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      r === role ? 'bg-brand-300' : 'bg-stone-300'
                    }`}
                  />
                  <span className="flex-1">{ROLE_LABELS[r]}</span>
                  {r === role && <span className="text-[10px] uppercase tracking-wide text-white/70">You</span>}
                </li>
              ))}
            </ol>
            <p className="mt-2 px-1 text-[11px] leading-relaxed text-stone-500">
              Your role sets the default rights. A manager can add or remove one-off grants on top; only a master admin can change the most sensitive ones.
            </p>
          </section>

          {/* who to ask */}
          <section>
            <h2 className="mb-3 text-sm font-semibold tracking-tight text-stone-900">Who to ask</h2>
            <div className="card space-y-2 p-3">
              {helpers.length === 0 && <p className="px-1 py-2 text-xs text-stone-500">No managers listed yet.</p>}
              {helpers.map((p) => (
                <div key={p.id} className="flex items-center gap-2.5 rounded-lg px-1 py-1">
                  <Avatar initials={initialsOf(p.full_name, p.email)} seed={p.id} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-stone-900">{p.full_name ?? p.email}</p>
                    <p className="truncate text-[11px] text-stone-500">{ROLE_LABELS[p.role]}</p>
                  </div>
                </div>
              ))}
              <p className="px-1 pt-1 text-[11px] leading-relaxed text-stone-500">
                Ask them for an extra right, a role change or help with an account.
              </p>
            </div>
          </section>
        </aside>
      </div>

      {granted.length > 0 && (
        <p className="mt-6 text-center text-[11px] text-stone-400">
          You hold {granted.length} right{granted.length === 1 ? '' : 's'} beyond your role default. Everything else follows from {ROLE_LABELS[role]}.
        </p>
      )}
    </div>
  )
}
