import { useMemo, useState, type DragEvent, type FormEvent } from 'react'
import { useDepartments } from '../../hooks/useDepartments'
import { useProfile } from '../../hooks/useProfile'
import { useInviteUser, useProfiles, useUpdateProfile } from '../../hooks/useProfiles'
import {
  useAllUserPermissions,
  useGrantPermission,
  useMyPermissions,
  usePermissionCatalog,
  useRevokePermission,
} from '../../hooks/usePermissions'
import { assignableRoles, ROLE_BADGES, ROLE_LABELS, ROLE_ORDER } from '../../lib/roles'
import type { Permission, Profile, UserRole } from '../../lib/types'

const SENSITIVE = ['users.remove', 'permissions.manage']

// Admin pages and the rights that open them. `grant` is the right added when
// the page is switched on.
const PAGE_ACCESS: { label: string; perms: string[]; grant: string }[] = [
  { label: 'Overview', perms: ['admin.access'], grant: 'admin.access' },
  { label: 'Users', perms: ['users.add', 'users.approve', 'users.role', 'users.department', 'users.remove'], grant: 'users.add' },
  { label: 'Departments', perms: ['departments.manage'], grant: 'departments.manage' },
  { label: 'Calendar', perms: ['calendar.manage'], grant: 'calendar.manage' },
  { label: 'Escalation', perms: ['escalation.manage'], grant: 'escalation.manage' },
  { label: 'Logs', perms: ['logs.view'], grant: 'logs.view' },
  { label: 'Rights', perms: ['permissions.manage'], grant: 'permissions.manage' },
]

const input =
  'rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-500 transition focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20'

export function RightsPage() {
  const { data: me } = useProfile()
  const { data: profiles } = useProfiles()
  const { data: departments } = useDepartments()
  const { data: catalog } = usePermissionCatalog()
  const { data: grants } = useAllUserPermissions()
  const { has } = useMyPermissions()
  const grant = useGrantPermission()
  const revoke = useRevokePermission()
  const invite = useInviteUser()
  const update = useUpdateProfile()

  const [search, setSearch] = useState('')
  const [deptFilter, setDeptFilter] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')
  const [inviteOpen, setInviteOpen] = useState(false)
  const [inviteMsg, setInviteMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  const canManage = has('permissions.manage')
  const canInvite = has('users.add')
  const canApprove = has('users.approve')
  const isMaster = me?.role === 'master_admin'
  const canGrant = (code: string) => canManage && (isMaster || !SENSITIVE.includes(code))
  const assignable = me ? assignableRoles(me.role) : []

  const deptName = (id: string | null | undefined) =>
    departments?.find((d) => d.id === id)?.name ?? 'No department'

  const grantsByUser = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const g of grants ?? []) map.set(g.user_id, [...(map.get(g.user_id) ?? []), g.permission])
    return map
  }, [grants])

  const groups = useMemo(() => {
    const map = new Map<string, Permission[]>()
    for (const p of catalog ?? []) map.set(p.group_name, [...(map.get(p.group_name) ?? []), p])
    return [...map.entries()]
  }, [catalog])

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (profiles ?? [])
      .filter((p) => !deptFilter || p.department_id === deptFilter)
      .filter((p) => !q || (p.full_name ?? '').toLowerCase().includes(q) || p.email.toLowerCase().includes(q))
      .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || a.email.localeCompare(b.email))
  }, [profiles, search, deptFilter])

  function showFlash(text: string) {
    setFlash(text)
    setTimeout(() => setFlash((f) => (f === text ? '' : f)), 2500)
  }

  function grantTo(userId: string, permission: string) {
    setError('')
    if (!canGrant(permission)) {
      setError(isMaster ? 'You cannot grant rights.' : 'Only the master admin can grant this right.')
      return
    }
    if (grantsByUser.get(userId)?.includes(permission)) return
    const target = profiles?.find((p) => p.id === userId)
    const label = catalog?.find((c) => c.code === permission)?.label ?? permission
    if (target && (catalog ?? []).some((c) => c.code === permission && c.default_roles.includes(target.role))) {
      setError(`${target.email} already has "${label}" from their role.`)
      setSelected(null)
      return
    }
    grant.mutate(
      { userId, permission },
      {
        onSuccess: () => showFlash(`Saved: granted "${label}".`),
        onError: (e) => setError(e instanceof Error ? e.message : 'Grant failed'),
      },
    )
    setSelected(null)
  }

  function revokeFrom(userId: string, permission: string) {
    setError('')
    if (!canGrant(permission)) {
      setError('Only the master admin can revoke this right.')
      return
    }
    const label = catalog?.find((c) => c.code === permission)?.label ?? permission
    revoke.mutate(
      { userId, permission },
      {
        onSuccess: () => showFlash(`Saved: revoked "${label}".`),
        onError: (e) => setError(e instanceof Error ? e.message : 'Revoke failed'),
      },
    )
  }

  function onDrop(e: DragEvent, userId: string) {
    e.preventDefault()
    setDragOver(null)
    const permission = e.dataTransfer.getData('text/plain')
    if (permission) grantTo(userId, permission)
  }

  async function onInvite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setInviteMsg(null)
    const form = e.currentTarget
    const fd = new FormData(form)
    try {
      await invite.mutateAsync({
        email: String(fd.get('email')),
        role: String(fd.get('role')) as UserRole,
        department_id: (fd.get('department_id') as string) || null,
      })
      setInviteMsg({ kind: 'ok', text: `Invite sent to ${fd.get('email')}` })
      form.reset()
    } catch (err) {
      setInviteMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Invite failed' })
    }
  }

  const roleDefaults = (p: Profile) =>
    (catalog ?? []).filter((c) => c.default_roles.includes(p.role)).map((c) => c.code)

  const paletteChip = (p: Permission) => {
    const grantable = canGrant(p.code)
    const locked = SENSITIVE.includes(p.code) && !isMaster
    return (
      <button
        key={p.code}
        type="button"
        draggable={grantable}
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', p.code)
          e.dataTransfer.effectAllowed = 'copy'
        }}
        onClick={() => setSelected((s) => (s === p.code ? null : p.code))}
        disabled={!grantable}
        title={locked ? 'Only the master admin can grant this right' : p.description}
        className={`rounded-full px-3 py-1 text-xs font-medium ring-1 transition ${
          selected === p.code
            ? 'bg-stone-900 text-white ring-stone-900'
            : grantable
              ? 'cursor-grab bg-white text-stone-700 ring-stone-200 hover:bg-stone-100'
              : 'cursor-not-allowed bg-stone-50 text-stone-400 ring-stone-200'
        }`}
      >
        {p.label}
        {locked && <span className="ml-1" aria-hidden="true">·</span>}
      </button>
    )
  }

  return (
    <div className="max-w-6xl">
      <h1 className="mb-1 text-xl font-semibold tracking-tight">Rights</h1>
      <p className="mb-6 text-sm text-stone-500">
        Drag a right onto a person to grant it, or select a right and click a person. Changes save
        automatically. Roles give their default rights; grants add on top.
      </p>

      {canInvite && (
        <div className="mb-4">
          <button
            type="button"
            onClick={() => setInviteOpen((v) => !v)}
            className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-800 active:scale-[0.98]"
          >
            {inviteOpen ? 'Close' : 'Add person'}
          </button>
          {inviteOpen && (
            <form
              onSubmit={onInvite}
              className="mt-3 grid gap-3 rounded-lg border border-stone-200 bg-white p-4 shadow-sm sm:grid-cols-[1fr_10rem_12rem_auto]"
            >
              <div>
                <label htmlFor="add-email" className="block text-sm font-medium text-stone-800">Email</label>
                <input id="add-email" name="email" type="email" required placeholder="name@gmail.com" className={`mt-1 w-full ${input}`} />
              </div>
              <div>
                <label htmlFor="add-role" className="block text-sm font-medium text-stone-800">Role</label>
                <select id="add-role" name="role" defaultValue={assignable[0] ?? 'member'} className={`mt-1 w-full ${input}`}>
                  {assignable.map((r) => (
                    <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="add-dept" className="block text-sm font-medium text-stone-800">Department</label>
                <select id="add-dept" name="department_id" className={`mt-1 w-full ${input}`}>
                  <option value="">None</option>
                  {departments?.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={invite.isPending || assignable.length === 0}
                  className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-800 active:scale-[0.98] disabled:opacity-60"
                >
                  {invite.isPending ? 'Sending…' : 'Invite'}
                </button>
              </div>
            </form>
          )}
          {inviteMsg && (
            <p className={`mt-2 text-sm ${inviteMsg.kind === 'ok' ? 'text-emerald-700' : 'text-red-600'}`}>{inviteMsg.text}</p>
          )}
        </div>
      )}

      {!canManage && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
          You can view rights but not change them.
        </p>
      )}
      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}
      {flash && <p className="mb-4 text-sm font-medium text-emerald-700">{flash}</p>}

      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <aside className="space-y-4">
          {groups.map(([group, perms]) => (
            <div key={group} className="rounded-lg border border-stone-200 bg-white p-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">{group}</p>
              <div className="flex flex-wrap gap-1.5">{perms.map(paletteChip)}</div>
            </div>
          ))}
          {selected && (
            <p className="rounded-lg bg-stone-900 px-3 py-2 text-xs text-white">
              “{catalog?.find((c) => c.code === selected)?.label}” selected - now click a person.
            </p>
          )}
        </aside>

        <section>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or email…"
              className={`${input} w-56`}
            />
            <select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className={input}>
              <option value="">All departments</option>
              {departments?.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
            <span className="ml-auto text-xs tabular-nums text-stone-500">{visible.length} people</span>
          </div>

          <ul className="space-y-2">
            {visible.map((p) => {
              const granted = grantsByUser.get(p.id) ?? []
              const defaults = roleDefaults(p)
              const isOver = dragOver === p.id
              return (
                <li
                  key={p.id}
                  onDragOver={(e) => {
                    e.preventDefault()
                    setDragOver(p.id)
                  }}
                  onDragLeave={() => setDragOver((v) => (v === p.id ? null : v))}
                  onDrop={(e) => onDrop(e, p.id)}
                  onClick={() => selected && grantTo(p.id, selected)}
                  className={`rounded-lg border bg-white px-4 py-3 transition ${
                    isOver ? 'border-brand-500 ring-2 ring-brand-500/30' : 'border-stone-200'
                  } ${selected ? 'cursor-pointer hover:border-brand-400' : ''}`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-stone-100 text-sm font-semibold text-stone-600">
                      {(p.full_name ?? p.email).charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-stone-900">
                        {p.full_name ?? p.email}
                        {me?.id === p.id && <span className="ml-1 text-xs font-normal text-stone-400">(you)</span>}
                      </span>
                      <span className="block truncate text-xs text-stone-500">{p.email}</span>
                    </span>
                    <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-semibold ${ROLE_BADGES[p.role]}`}>
                      {ROLE_LABELS[p.role]}
                    </span>
                    {canApprove ? (
                      <select
                        value={p.department_id ?? ''}
                        onChange={(e) => update.mutate({ id: p.id, department_id: e.target.value || null })}
                        onClick={(e) => e.stopPropagation()}
                        className="rounded-lg border border-stone-300 px-2 py-0.5 text-[11px] text-stone-700"
                        aria-label={`Department for ${p.email}`}
                      >
                        <option value="">No department</option>
                        {departments?.map((d) => (
                          <option key={d.id} value={d.id}>{d.name}</option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-[11px] text-stone-500">{deptName(p.department_id)}</span>
                    )}
                    {p.status !== 'approved' && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          p.status === 'pending' ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-700'
                        }`}
                      >
                        {p.status}
                      </span>
                    )}
                  </div>

                  <div className="mt-2 space-y-1 pl-10">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="w-14 shrink-0 text-[10px] font-semibold uppercase tracking-wide text-stone-400">
                        Role
                      </span>
                      {defaults.map((code) => (
                        <span
                          key={code}
                          className="rounded-full border border-stone-200 px-2 py-0.5 text-[11px] text-stone-500"
                          title="From the role"
                        >
                          {catalog?.find((c) => c.code === code)?.label ?? code}
                        </span>
                      ))}
                      {defaults.length === 0 && <span className="text-[11px] text-stone-400">none</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="w-14 shrink-0 text-[10px] font-semibold uppercase tracking-wide text-stone-400">
                        Granted
                      </span>                      {granted.map((code) => (
                        <span
                          key={code}
                          className="flex items-center gap-1 rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-medium text-brand-800"
                          title="Granted on top of the role"
                        >
                          {catalog?.find((c) => c.code === code)?.label ?? code}
                          {canGrant(code) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                revokeFrom(p.id, code)
                              }}
                              className="rounded-full text-brand-700 hover:text-red-600"
                              aria-label={`Revoke ${code} from ${p.email}`}
                            >
                              ×
                            </button>
                          )}
                        </span>
                      ))}
                      {granted.length === 0 && <span className="text-[11px] text-stone-400">none</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="w-14 shrink-0 text-[10px] font-semibold uppercase tracking-wide text-stone-400">
                        Pages
                      </span>
                      {PAGE_ACCESS.map((pg) => {
                        const fromRole = pg.perms.some((code) =>
                          (catalog ?? []).some((c) => c.code === code && c.default_roles.includes(p.role)),
                        )
                        const grantedPerms = pg.perms.filter((code) => granted.includes(code))
                        const active = fromRole || grantedPerms.length > 0
                        const locked = fromRole
                        const canToggle = !locked && canGrant(pg.grant)
                        return (
                          <button
                            key={pg.label}
                            type="button"
                            disabled={!canToggle}
                            title={
                              locked
                                ? 'From the role'
                                : active
                                  ? `Turn off ${pg.label}`
                                  : canToggle
                                    ? `Give ${pg.label} access`
                                    : 'You cannot change this page access'
                            }
                            onClick={(e) => {
                              e.stopPropagation()
                              if (active) for (const code of grantedPerms) revokeFrom(p.id, code)
                              else grantTo(p.id, pg.grant)
                            }}
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium transition ${
                              active
                                ? locked
                                  ? 'bg-stone-200 text-stone-600'
                                  : 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300'
                                : canToggle
                                  ? 'border border-dashed border-stone-300 text-stone-500 hover:border-brand-400 hover:text-brand-700'
                                  : 'border border-dashed border-stone-200 text-stone-300'
                            }`}
                          >
                            {pg.label} {active ? '✓' : '+'}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </li>
              )
            })}
            {visible.length === 0 && (
              <li className="rounded-lg border border-stone-200 bg-white px-4 py-6 text-center text-sm text-stone-500">
                No people match.
              </li>
            )}
          </ul>
        </section>
      </div>
    </div>
  )
}
