import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDepartments } from '../../hooks/useDepartments'
import { useDeleteUser, useProfiles, useUpdateProfile } from '../../hooks/useProfiles'
import { useProfile } from '../../hooks/useProfile'
import { useMyPermissions } from '../../hooks/usePermissions'
import { Icon } from '../../components/icons'
import { Avatar, Badge, EmptyState, PageHeader, Tabs } from '../../components/ui'
import { assignableRoles, initialsOf, ROLE_BADGES, ROLE_LABELS, ROLE_ORDER, roleProfile } from '../../lib/roles'
import type { ProfileStatus, UserRole } from '../../lib/types'

const statusTone: Record<ProfileStatus, 'brand' | 'emerald' | 'rose'> = {
  pending: 'brand',
  approved: 'emerald',
  suspended: 'rose',
}

type Filter = 'all' | 'pending' | 'approved' | 'suspended'

export function UsersPage() {
  const { data: me } = useProfile()
  const { has } = useMyPermissions()
  const { data: profiles, isLoading } = useProfiles()
  const { data: departments } = useDepartments()
  const update = useUpdateProfile()
  const remove = useDeleteUser()
  const roles = me ? assignableRoles(me.role) : []

  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [deptFilter, setDeptFilter] = useState('')

  const pending = profiles?.filter((p) => p.status === 'pending') ?? []

  const counts = useMemo(() => {
    const all = profiles ?? []
    return {
      all: all.length,
      pending: all.filter((p) => p.status === 'pending').length,
      approved: all.filter((p) => p.status === 'approved').length,
      suspended: all.filter((p) => p.status === 'suspended').length,
    }
  }, [profiles])

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (profiles ?? [])
      .filter((p) => filter === 'all' || p.status === filter)
      .filter((p) => !deptFilter || p.department_id === deptFilter)
      .filter((p) => !q || (p.full_name ?? '').toLowerCase().includes(q) || p.email.toLowerCase().includes(q))
      .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || (a.full_name ?? a.email).localeCompare(b.full_name ?? b.email))
  }, [profiles, filter, search, deptFilter])

  const deptName = (id: string | null) => departments?.find((d) => d.id === id)?.name ?? 'No department'

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        icon="users"
        eyebrow="People"
        title="Users & roles"
        description={`Add people, approve new accounts and set roles. You can assign: ${roles.map((r) => ROLE_LABELS[r]).join(', ') || 'nothing'}.`}
        actions={
          has('users.add') && (
            <Link to="/people/add" className="btn btn-primary">
              <Icon name="plus" size={15} /> Add person
            </Link>
          )
        }
      />

      {has('users.add') && (
        <p className="mb-4 -mt-2 text-xs text-stone-500">
          {has('users.approve')
            ? 'People you add are approved immediately because you can approve accounts.'
            : 'People you add wait for approval by an admin or management before they can sign in.'}
        </p>
      )}

      {/* pending queue */}
      {pending.length > 0 && (
        <section className="mb-6 overflow-hidden rounded-2xl border border-brand-200 bg-brand-50/40">
          <div className="flex items-center gap-2 border-b border-brand-200/70 px-4 py-2.5">
            <span className="grid h-6 w-6 place-items-center rounded-lg bg-brand-500 text-white">
              <Icon name="clock" size={13} />
            </span>
            <h2 className="text-sm font-semibold text-brand-900">Waiting for approval</h2>
            <span className="rounded-full bg-brand-200 px-1.5 py-0.5 text-[10px] font-bold text-brand-900">{pending.length}</span>
            <p className="ml-auto hidden text-[11px] text-brand-700 sm:block">Review the role and department, then approve.</p>
          </div>
          <ul className="divide-y divide-brand-200/50">
            {pending.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Avatar initials={initialsOf(p.full_name, p.email)} seed={p.id} size="md" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-stone-900">{p.full_name ?? p.email}</p>
                  <p className="truncate text-xs text-stone-500">{p.email}</p>
                </div>
                <select
                  value={p.role}
                  onChange={(e) => update.mutate({ id: p.id, role: e.target.value as UserRole })}
                  className="field w-auto py-1.5 text-xs"
                  aria-label={`Role for ${p.email}`}
                  disabled={!has('users.role') || (!roles.includes(p.role) && !roles.length)}
                >
                  {[...new Set([p.role, ...roles])].map((r) => (
                    <option key={r} value={r} disabled={!roles.includes(r)}>{ROLE_LABELS[r]}</option>
                  ))}
                </select>
                <select
                  value={p.department_id ?? ''}
                  onChange={(e) => update.mutate({ id: p.id, department_id: e.target.value || null })}
                  className="field w-auto py-1.5 text-xs"
                  aria-label={`Department for ${p.email}`}
                  disabled={!has('users.department')}
                >
                  <option value="">No department</option>
                  {departments?.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
                {has('users.approve') && (
                  <>
                    <button
                      type="button"
                      onClick={() => update.mutate({ id: p.id, status: 'approved' })}
                      className="btn btn-primary btn-sm"
                    >
                      <Icon name="check" size={13} /> Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => update.mutate({ id: p.id, status: 'suspended' })}
                      className="btn btn-danger btn-sm"
                    >
                      Reject
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* filters */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Tabs
          tabs={[
            { id: 'all', label: 'Everyone', count: counts.all },
            { id: 'approved', label: 'Approved', count: counts.approved },
            { id: 'pending', label: 'Pending', count: counts.pending },
            { id: 'suspended', label: 'Suspended', count: counts.suspended },
          ]}
          value={filter}
          onChange={setFilter}
          size="sm"
        />
        <div className="relative ml-auto">
          <Icon name="search" size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search people…"
            className="field w-44 py-1.5 pl-8 text-xs"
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
      </div>

      {isLoading ? (
        <div className="skeleton h-64 rounded-2xl" />
      ) : visible.length === 0 ? (
        <EmptyState icon="users" title="No people match" description="Try a different search or filter." />
      ) : (
        <div className="card overflow-hidden">
          <ul className="divide-y divide-stone-100">
            {visible.map((p) => {
              const role = roleProfile(p.role)
              const isMe = p.id === me?.id
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3 transition hover:bg-stone-50/70">
                  <Avatar initials={initialsOf(p.full_name, p.email)} seed={p.id} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-sm font-medium text-stone-900">
                      {p.full_name ?? '—'}
                      {isMe && <span className="chip bg-stone-900 text-white">you</span>}
                    </p>
                    <p className="truncate text-xs text-stone-500">{p.email}</p>
                  </div>

                  <div className="hidden w-40 shrink-0 sm:block">
                    <p className="truncate text-xs text-stone-600">{deptName(p.department_id)}</p>
                    <p className="truncate text-[10px] text-stone-400">{role.tagline}</p>
                  </div>

                  <select
                    value={p.role}
                    onChange={(e) => update.mutate({ id: p.id, role: e.target.value as UserRole })}
                    className={`w-auto shrink-0 cursor-pointer rounded-full border-0 px-2.5 py-1 text-xs font-medium ${ROLE_BADGES[p.role]}`}
                    aria-label={`Role for ${p.email}`}
                    disabled={p.id === me?.id || !has('users.role')}
                  >
                    {[...new Set<UserRole>([p.role, ...roles])].map((r) => (
                      <option key={r} value={r} disabled={!roles.includes(r)}>{ROLE_LABELS[r]}</option>
                    ))}
                  </select>

                  <Badge tone={statusTone[p.status]} dot>{p.status}</Badge>

                  <div className="flex shrink-0 items-center gap-1">
                    {has('users.approve') && p.status !== 'approved' && (
                      <button
                        type="button"
                        onClick={() => update.mutate({ id: p.id, status: 'approved' })}
                        className="btn btn-quiet btn-sm text-emerald-700"
                        title="Approve"
                      >
                        <Icon name="check" size={14} />
                      </button>
                    )}
                    {has('users.approve') && p.status === 'approved' && p.id !== me?.id && (
                      <button
                        type="button"
                        onClick={() => update.mutate({ id: p.id, status: 'suspended' })}
                        className="btn btn-quiet btn-sm text-amber-700"
                        title="Suspend"
                      >
                        <Icon name="lock" size={14} />
                      </button>
                    )}
                    {has('users.remove') && p.id !== me?.id && (
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Remove ${p.email} permanently?`)) remove.mutate(p.id)
                        }}
                        className="btn btn-quiet btn-sm text-rose-600"
                        title="Remove"
                      >
                        <Icon name="x" size={14} />
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
