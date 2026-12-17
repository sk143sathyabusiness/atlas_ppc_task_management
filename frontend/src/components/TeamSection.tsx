import { useDepartments } from '../hooks/useDepartments'
import { useProfile } from '../hooks/useProfile'
import { useProfiles } from '../hooks/useProfiles'
import { useAllUserPermissions, usePermissionCatalog } from '../hooks/usePermissions'
import type { ProfileStatus, UserRole } from '../lib/types'
import { ROLE_BADGES, ROLE_LABELS, ROLE_ORDER, canSeeAllDepartments } from '../lib/roles'

const STATUS_STYLES: Record<ProfileStatus, string> = {
  approved: 'bg-emerald-100 text-emerald-800',
  pending: 'bg-amber-100 text-amber-800',
  suspended: 'bg-red-100 text-red-700',
}

const STATUS_RANK: Record<ProfileStatus, number> = { approved: 0, pending: 1, suspended: 2 }

interface AccessItem {
  label: string
  granted: boolean
}

function AccessChips({ items, tone = 'light' }: { items: AccessItem[]; tone?: 'light' | 'dark' }) {
  return (
    <span className="flex flex-wrap gap-1">
      {items.map(({ label, granted }) => (
        <span
          key={`${granted ? 'g' : 'r'}-${label}`}
          title={granted ? 'Granted on top of the role' : 'From the role'}
          className={
            tone === 'dark'
              ? granted
                ? 'rounded-full bg-brand-300 px-2 py-0.5 text-[11px] font-semibold text-brand-900'
                : 'rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-medium text-white'
              : granted
                ? 'rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-medium text-brand-800 ring-1 ring-brand-300'
                : 'rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600'
          }
        >
          {granted && <span aria-hidden="true">+ </span>}
          {label}
        </span>
      ))}
    </span>
  )
}

export function TeamSection() {
  const { data: me } = useProfile()
  const { data: profiles } = useProfiles()
  const { data: departments } = useDepartments()
  const { data: catalog } = usePermissionCatalog()
  const { data: grants } = useAllUserPermissions()

  const deptName = (id: string | null | undefined) =>
    departments?.find((d) => d.id === id)?.name ?? 'No department'

  const labelOf = (code: string) => catalog?.find((c) => c.code === code)?.label ?? code

  // Role defaults + explicit grants; a granted right that the role already
  // gives is shown once, as granted.
  function accessFor(userId: string, role: UserRole): AccessItem[] {
    const granted = new Set((grants ?? []).filter((g) => g.user_id === userId).map((g) => g.permission))
    const defaults = (catalog ?? []).filter((c) => c.default_roles.includes(role)).map((c) => c.code)
    return [
      ...defaults.filter((code) => !granted.has(code)).map((code) => ({ label: labelOf(code), granted: false })),
      ...[...granted].map((code) => ({ label: labelOf(code), granted: true })),
    ]
  }

  const people = (profiles ?? [])
    .filter((p) => (me ? canSeeAllDepartments(me.role) || p.department_id === me.department_id : false))
    .slice()
    .sort((a, b) => {
      const role = ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role)
      if (role !== 0) return role
      const status = STATUS_RANK[a.status] - STATUS_RANK[b.status]
      if (status !== 0) return status
      return (a.full_name ?? a.email).localeCompare(b.full_name ?? b.email)
    })

  return (
    <section className="mb-8">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-stone-500">Team &amp; access</h2>
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <div className="animate-rise rounded-lg bg-gradient-to-br from-stone-900 via-stone-800 to-brand-900 p-5 text-white shadow-sm">
          <p className="text-xs uppercase tracking-wide text-stone-300">Your access</p>
          {me ? (
            <>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${ROLE_BADGES[me.role]}`}>
                  {ROLE_LABELS[me.role]}
                </span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLES[me.status]}`}>
                  {me.status}
                </span>
              </div>
              <p className="mt-2 text-sm text-stone-200">
                {me.full_name ?? me.email} · {deptName(me.department_id)}
              </p>
              <div className="mt-3">
                <AccessChips items={accessFor(me.id, me.role)} tone="dark" />
              </div>
            </>
          ) : (
            <p className="mt-2 text-sm text-stone-300">Loading…</p>
          )}
        </div>

        <div className="animate-rise animate-rise-1 rounded-lg border border-stone-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-stone-200 px-4 py-2.5">
            <span className="text-sm font-semibold text-stone-900">
              {me && canSeeAllDepartments(me.role) ? 'Everyone' : 'Your department'}
            </span>
            <span className="text-xs tabular-nums text-stone-500">{people.length} people</span>
          </div>
          <ul className="max-h-96 divide-y divide-stone-100 overflow-y-auto">
            {people.length === 0 && (
              <li className="px-4 py-6 text-center text-sm text-stone-500">No people to show yet.</li>
            )}
            {people.map((p) => (
              <li key={p.id} className="px-4 py-3 transition hover:bg-stone-50">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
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
                  <span className="ml-auto flex flex-wrap items-center gap-1.5">
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${ROLE_BADGES[p.role]}`}>
                      {ROLE_LABELS[p.role]}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLES[p.status]}`}>
                      {p.status}
                    </span>
                    <span className="rounded-full bg-stone-50 px-2 py-0.5 text-[11px] text-stone-500">
                      {deptName(p.department_id)}
                    </span>
                  </span>
                </div>
                <div className="mt-1.5 pl-11">
                  <AccessChips items={accessFor(p.id, p.role)} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
