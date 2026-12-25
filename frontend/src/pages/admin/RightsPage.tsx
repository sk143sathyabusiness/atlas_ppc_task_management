import { useMemo, useState, type DragEvent } from 'react'
import { Link } from 'react-router-dom'
import { useDepartments } from '../../hooks/useDepartments'
import { useProfile } from '../../hooks/useProfile'
import { useProfiles, useUpdateProfile } from '../../hooks/useProfiles'
import {
  useAllUserPermissions,
  useGrantPermission,
  useMyPermissions,
  usePermissionCatalog,
  useRevokePermission,
} from '../../hooks/usePermissions'
import { ROLE_BADGES, ROLE_LABELS, ROLE_ORDER, initialsOf } from '../../lib/roles'
import type { Permission, Profile } from '../../lib/types'
import { Icon } from '../../components/icons'
import { Avatar, Badge, EmptyState, PageHeader } from '../../components/ui'

const SENSITIVE = ['users.remove', 'permissions.manage']

// Admin pages and the rights that open them. `grant` is the right added when
// the page is switched on.
const PAGE_ACCESS: { label: string; perms: string[]; grant: string }[] = [
  { label: 'Overview', perms: ['admin.access'], grant: 'admin.access' },
  { label: 'Revoke tasks', perms: ['tasks.revoke'], grant: 'tasks.revoke' },
  { label: 'Users', perms: ['users.add', 'users.approve', 'users.role', 'users.department', 'users.remove'], grant: 'users.add' },
  { label: 'Departments', perms: ['departments.manage'], grant: 'departments.manage' },
  { label: 'Calendar', perms: ['calendar.manage'], grant: 'calendar.manage' },
  { label: 'Escalation', perms: ['escalation.manage'], grant: 'escalation.manage' },
  { label: 'Logs', perms: ['logs.view'], grant: 'logs.view' },
  { label: 'Rights', perms: ['permissions.manage'], grant: 'permissions.manage' },
]

export function RightsPage() {
  const { data: me } = useProfile()
  const { data: profiles } = useProfiles()
  const { data: departments } = useDepartments()
  const { data: catalog } = usePermissionCatalog()
  const { data: grants } = useAllUserPermissions()
  const { has } = useMyPermissions()
  const grant = useGrantPermission()
  const revoke = useRevokePermission()
  const update = useUpdateProfile()

  const [search, setSearch] = useState('')
  const [deptFilter, setDeptFilter] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')

  const canManage = has('permissions.manage')
  const canInvite = has('users.add')
  const canApprove = has('users.approve')
  const isMaster = me?.role === 'master_admin'
  const canGrant = (code: string) => canManage && (isMaster || !SENSITIVE.includes(code))
  // Access details are for managers and for yourself only - members never
  // see other people's rights.
  const seesAccessDetails = (p: Profile) =>
    p.id === me?.id || ['master_admin', 'admin', 'management'].includes(me?.role ?? '')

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

  const roleDefaults = (p: Profile) =>
    (catalog ?? []).filter((c) => c.default_roles.includes(p.role)).map((c) => c.code)

  const paletteChip = (p: Permission) => {
    const grantable = canGrant(p.code)
    const locked = SENSITIVE.includes(p.code) && !isMaster
    const active = selected === p.code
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
        className={`chip ring-1 transition ${
          active
            ? 'bg-stone-900 text-white ring-stone-900 shadow-sm'
            : grantable
              ? 'cursor-grab bg-white text-stone-700 ring-stone-200 hover:bg-brand-50 hover:text-brand-800 hover:ring-brand-300 active:cursor-grabbing'
              : 'cursor-not-allowed bg-stone-50 text-stone-400 ring-stone-200'
        }`}
      >
        {grantable && !active && <Icon name="key" size={11} className="text-stone-400" />}
        {locked && <Icon name="lock" size={11} />}
        {p.label}
        {locked && <span aria-hidden="true">·</span>}
      </button>
    )
  }

  const canSeeRights = canManage && ['master_admin', 'admin', 'ppc', 'management'].includes(me?.role ?? '')
  if (!canSeeRights) {
    return (
      <div className="mx-auto max-w-xl">
        <PageHeader icon="key" eyebrow="Access" title="Rights" />
        <EmptyState
          icon="lock"
          title="Rights are managed by managers"
          description="Rights management is available to master admin, admin, PPC and management only."
        />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        icon="key"
        eyebrow="Access"
        title="Rights"
        description="Drag a right onto a person to grant it, or select a right and click a person. Changes save automatically. Roles give their default rights; grants add on top."
        actions={
          canInvite ? (
            <Link to="/people/add" className="btn btn-primary">
              <Icon name="plus" size={15} /> Add person
            </Link>
          ) : undefined
        }
      />

      {!canManage && (
        <p className="mb-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          <Icon name="lock" size={14} /> You can view rights but not change them.
        </p>
      )}
      {error && (
        <p className="animate-pop mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          <Icon name="alert" size={14} /> {error}
        </p>
      )}
      {flash && (
        <p className="animate-pop mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-700">
          <Icon name="checkCircle" size={14} /> {flash}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        <aside className="space-y-3">
          {selected && (
            <p className="animate-pop sticky top-2 z-10 flex items-center gap-2 rounded-xl bg-stone-900 px-3 py-2.5 text-xs text-white shadow-lg">
              <Icon name="key" size={13} className="shrink-0 text-brand-300" />
              <span>“{catalog?.find((c) => c.code === selected)?.label}” selected - now click a person.</span>
            </p>
          )}
          {groups.map(([group, perms], gi) => (
            <div key={group} className={`card animate-rise p-3.5${gi < 4 ? ` delay-${gi + 1}` : ''}`}>
              <p className="eyebrow mb-2">{group}</p>
              <div className="flex flex-wrap gap-1.5">{perms.map(paletteChip)}</div>
            </div>
          ))}
          <p className="flex items-start gap-1.5 px-1 text-[11px] leading-relaxed text-stone-400">
            <Icon name="lock" size={12} className="mt-0.5 shrink-0" />
            Locked rights are reserved for the master admin.
          </p>
        </aside>

        <section>
          <div className="card mb-3 flex flex-wrap items-center gap-2 p-3">
            <div className="relative">
              <Icon name="search" size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or email…"
                className="field w-56 py-1.5 pl-8 text-xs"
                aria-label="Search people"
              />
            </div>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="field w-auto py-1.5 text-xs"
              aria-label="Filter by department"
            >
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
              const isMe = me?.id === p.id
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
                  className={`card px-4 py-3 transition ${
                    isOver
                      ? 'border-brand-500 ring-2 ring-brand-500/30'
                      : selected
                        ? 'cursor-pointer border-dashed border-stone-300 hover:border-brand-400 hover:shadow-md'
                        : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Avatar initials={initialsOf(p.full_name, p.email)} seed={p.id} size="sm" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-stone-900">
                        {p.full_name ?? p.email}
                        {isMe && <span className="ml-1 text-xs font-normal text-stone-400">(you)</span>}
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
                        className="field w-auto py-0.5 text-[11px]"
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
                      <Badge tone={p.status === 'pending' ? 'amber' : 'rose'} dot>
                        {p.status}
                      </Badge>
                    )}
                  </div>

                  {seesAccessDetails(p) && (
                    <div className="mt-2.5 space-y-1.5 border-t border-stone-100 pt-2.5 pl-10">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="w-14 shrink-0 text-[10px] font-semibold uppercase tracking-wide text-stone-400">
                          Access
                        </span>
                        {defaults
                          .filter((code) => !granted.includes(code))
                          .map((code) => (
                            <span
                              key={code}
                              className="rounded-full border border-stone-200 bg-stone-50 px-2 py-0.5 text-[11px] text-stone-500"
                              title="From the role"
                            >
                              {catalog?.find((c) => c.code === code)?.label ?? code}
                            </span>
                          ))}
                        {granted.map((code) => (
                          <span
                            key={code}
                            className="flex items-center gap-1 rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-medium text-brand-800 ring-1 ring-brand-200"
                            title="Granted on top of the role"
                          >
                            <Icon name="sparkle" size={10} className="text-brand-600" />
                            {catalog?.find((c) => c.code === code)?.label ?? code}
                            {canGrant(code) && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  revokeFrom(p.id, code)
                                }}
                                className="-mr-0.5 rounded-full px-0.5 text-brand-700 transition hover:bg-rose-100 hover:text-rose-600"
                                aria-label={`Revoke ${code} from ${p.email}`}
                              >
                                ×
                              </button>
                            )}
                          </span>
                        ))}
                        {defaults.length === 0 && granted.length === 0 && (
                          <span className="text-[11px] text-stone-400">none</span>
                        )}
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
                                    ? 'bg-stone-100 text-stone-600 ring-1 ring-stone-200'
                                    : 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300'
                                  : canToggle
                                    ? 'border border-dashed border-stone-300 bg-white text-stone-500 hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700'
                                    : 'border border-dashed border-stone-200 text-stone-300'
                              }`}
                            >
                              {pg.label} {active ? '✓' : '+'}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
            {visible.length === 0 && (
              <li>
                <EmptyState icon="users" title="No people match." description="Try a different search or department." />
              </li>
            )}
          </ul>
        </section>
      </div>
    </div>
  )
}
