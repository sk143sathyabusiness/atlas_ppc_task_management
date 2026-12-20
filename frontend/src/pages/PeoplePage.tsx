import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDepartments } from '../hooks/useDepartments'
import { useProfile } from '../hooks/useProfile'
import { useDeleteUser, useProfiles, useUpdateProfile } from '../hooks/useProfiles'
import { useMyPermissions } from '../hooks/usePermissions'
import { Icon } from '../components/icons'
import { Avatar, Badge, EmptyState, PageHeader, StatTile, Tabs } from '../components/ui'
import {
  assignableRoles,
  initialsOf,
  ROLE_BADGES,
  ROLE_LABELS,
  ROLE_ORDER,
  roleProfile,
} from '../lib/roles'
import type { ProfileStatus, UserRole } from '../lib/types'

const STATUS_TONE: Record<ProfileStatus, 'brand' | 'emerald' | 'rose'> = {
  pending: 'brand',
  approved: 'emerald',
  suspended: 'rose',
}

type Filter = 'all' | 'pending' | 'approved' | 'suspended'

// Directory of everyone in the organisation. Mirrors the Admin user
// management surface so people with people-rights but no Admin access can
// still add, approve and re-role colleagues without leaving the workspace.
export function PeoplePage() {
  const { data: me } = useProfile()
  const { has } = useMyPermissions()
  const { data: profiles, isLoading } = useProfiles()
  const { data: departments } = useDepartments()
  const update = useUpdateProfile()
  const remove = useDeleteUser()
  const roles = me ? assignableRoles(me.role) : []

  const [search, setSearch] = useState('')
  const [deptFilter, setDeptFilter] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  const all = profiles ?? []

  const counts = useMemo(
    () => ({
      total: all.length,
      pending: all.filter((p) => p.status === 'pending').length,
      approved: all.filter((p) => p.status === 'approved').length,
      suspended: all.filter((p) => p.status === 'suspended').length,
    }),
    [all],
  )

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return all
      .filter((p) => filter === 'all' || p.status === filter)
      .filter((p) => !deptFilter || p.department_id === deptFilter)
      .filter(
        (p) =>
          !q ||
          (p.full_name ?? '').toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q) ||
          ROLE_LABELS[p.role].toLowerCase().includes(q),
      )
      .sort(
        (a, b) =>
          ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) ||
          (a.full_name ?? a.email).localeCompare(b.full_name ?? b.email),
      )
  }, [all, search, deptFilter, filter])

  const deptName = (id: string | null) => departments?.find((d) => d.id === id)?.name ?? 'No department'

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        icon="users"
        eyebrow="People"
        title="People directory"
        description="Everyone in the organisation, their role and their department. Add people, approve new accounts and keep roles accurate."
        actions={
          has('users.add') && (
            <Link to="/people/add" className="btn btn-primary">
              <Icon name="plus" size={15} /> Add person
            </Link>
          )
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="People" value={counts.total} icon="users" tone="neutral" delay={1} />
        <StatTile label="Approved" value={counts.approved} icon="checkCircle" tone="emerald" delay={2} />
        <StatTile label="Waiting" value={counts.pending} icon="clock" tone="brand" delay={3} />
        <StatTile label="Suspended" value={counts.suspended} icon="lock" tone="rose" delay={4} />
      </div>

      {counts.pending > 0 && has('users.approve') && (
        <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-brand-200 bg-brand-50/40 px-4 py-2.5">
          <span className="grid h-6 w-6 place-items-center rounded-lg bg-brand-500 text-white">
            <Icon name="clock" size={13} />
          </span>
          <p className="text-sm font-semibold text-brand-900">
            {counts.pending} {counts.pending === 1 ? 'person is' : 'people are'} waiting for approval
          </p>
          {has('admin.access') ? (
            <Link to="/admin/users" className="ml-auto text-xs font-medium text-brand-800 hover:underline">
              Open the approval queue →
            </Link>
          ) : (
            <span className="ml-auto text-[11px] text-brand-700">Approve them from the list below.</span>
          )}
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Tabs
          tabs={[
            { id: 'all', label: 'Everyone', count: counts.total },
            { id: 'approved', label: 'Approved', count: counts.approved },
            { id: 'pending', label: 'Pending', count: counts.pending },
            { id: 'suspended', label: 'Suspended', count: counts.suspended },
          ]}
          value={filter}
          onChange={setFilter}
          size="sm"
        />
        <div className="relative ml-auto flex-1 sm:max-w-xs">
          <Icon
            name="search"
            size={14}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400"
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search people…"
            className="field py-1.5 pl-8 text-xs"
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
        <span className="text-xs tabular-nums text-stone-500">
          {visible.length} of {counts.total}
        </span>
      </div>

      {isLoading ? (
        <div className="skeleton h-64 rounded-2xl" />
      ) : visible.length === 0 ? (
        <EmptyState icon="users" title="No people match" description="Try a different search or department." />
      ) : (
        <div className="card overflow-hidden">
          <ul className="divide-y divide-stone-100">
            {visible.map((p) => {
              const role = roleProfile(p.role)
              const isMe = p.id === me?.id
              return (
                <li
                  key={p.id}
                  className="flex flex-wrap items-center gap-3 px-4 py-3 transition hover:bg-stone-50/70"
                >
                  <Avatar initials={initialsOf(p.full_name, p.email)} seed={p.id} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate text-sm font-medium text-stone-900">
                      {p.full_name ?? '—'}
                      {isMe && <span className="chip bg-stone-900 px-1.5 py-px text-[10px] text-white">you</span>}
                    </p>
                    <p className="truncate text-xs text-stone-500">{p.email}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1 truncate text-[11px] text-stone-400">
                      <Icon name="building" size={11} />
                      {has('users.department') ? (
                        <select
                          value={p.department_id ?? ''}
                          onChange={(e) => update.mutate({ id: p.id, department_id: e.target.value || null })}
                          className="cursor-pointer rounded-md border-0 bg-transparent p-0 text-[11px] font-medium text-stone-500 hover:text-stone-800"
                          aria-label={`Department for ${p.email}`}
                        >
                          <option value="">No department</option>
                          {departments?.map((d) => (
                            <option key={d.id} value={d.id}>{d.name}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="truncate">{deptName(p.department_id)}</span>
                      )}
                      <span className="text-stone-300">·</span> <span className="truncate">{role.tagline}</span>
                    </p>
                  </div>

                  {has('users.role') ? (
                    <select
                      value={p.role}
                      onChange={(e) => update.mutate({ id: p.id, role: e.target.value as UserRole })}
                      className={`w-auto shrink-0 cursor-pointer rounded-full border-0 px-2.5 py-1 text-xs font-medium ${ROLE_BADGES[p.role]}`}
                      aria-label={`Role for ${p.email}`}
                      disabled={isMe}
                    >
                      {[...new Set<UserRole>([p.role, ...roles])].map((r) => (
                        <option key={r} value={r} disabled={!roles.includes(r)}>{ROLE_LABELS[r]}</option>
                      ))}
                    </select>
                  ) : (
                    <span className={`chip shrink-0 ${role.chip}`}>
                      <Icon name="shield" size={11} /> {ROLE_LABELS[p.role]}
                    </span>
                  )}

                  <Badge tone={STATUS_TONE[p.status]} dot>{p.status}</Badge>

                  <div className="flex shrink-0 items-center gap-1">
                    {has('users.approve') && p.status === 'pending' && (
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
                    {has('users.approve') && p.status === 'suspended' && (
                      <button
                        type="button"
                        onClick={() => update.mutate({ id: p.id, status: 'approved' })}
                        className="btn btn-quiet btn-sm text-emerald-700"
                        title="Approve"
                        aria-label={`Approve ${p.email}`}
                      >
                        <Icon name="check" size={14} />
                      </button>
                    )}
                    {has('users.approve') && p.status === 'approved' && !isMe && (
                      <button
                        type="button"
                        onClick={() => update.mutate({ id: p.id, status: 'suspended' })}
                        className="btn btn-quiet btn-sm text-amber-700"
                        title="Suspend"
                        aria-label={`Suspend ${p.email}`}
                      >
                        <Icon name="lock" size={14} />
                      </button>
                    )}
                    {has('users.remove') && !isMe && (
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Remove ${p.email} permanently?`)) remove.mutate(p.id)
                        }}
                        className="btn btn-quiet btn-sm text-rose-600"
                        title="Remove"
                        aria-label={`Remove ${p.email}`}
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

      {has('users.add') && (
        <p className="mt-4 flex items-start gap-1.5 text-[11px] leading-relaxed text-stone-500">
          <Icon name="alert" size={12} className="mt-0.5 shrink-0 text-stone-400" />
          {has('users.approve')
            ? 'People you add are approved immediately because you can approve accounts.'
            : 'People you add wait for approval by an admin or management before they can sign in.'}
        </p>
      )}
    </div>
  )
}
