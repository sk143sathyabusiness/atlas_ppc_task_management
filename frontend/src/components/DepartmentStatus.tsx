import { useDepartments } from '../hooks/useDepartments'
import { useProfiles } from '../hooks/useProfiles'
import { useProfile } from '../hooks/useProfile'
import { useTasks } from '../hooks/useTasks'
import { ROLE_LABELS } from '../lib/roles'
import type { Profile } from '../lib/types'

const tone = {
  red: { ring: 'border-red-200', bar: 'bg-red-500', chip: 'bg-red-100 text-red-700', label: 'Behind' },
  amber: { ring: 'border-brand-200', bar: 'bg-brand-500', chip: 'bg-brand-100 text-brand-800', label: 'In production' },
  emerald: { ring: 'border-emerald-200', bar: 'bg-emerald-500', chip: 'bg-emerald-100 text-emerald-800', label: 'Clear' },
} as const

function initials(p: Profile): string {
  const source = p.full_name ?? p.email
  return source
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')
}

export function DepartmentStatus() {
  const { data: departments } = useDepartments()
  const { data: profiles } = useProfiles()
  const { data: tasks } = useTasks()
  const { data: me } = useProfile()
  const today = new Date().toISOString().slice(0, 10)

  const rows = (departments ?? [])
    .map((d) => {
      const people = (profiles ?? []).filter((p) => p.department_id === d.id)
      const hod = people.find((p) => p.role === 'hod') ?? people.find((p) => p.role === 'management')
      const deptTasks = (tasks ?? []).filter((t) => t.department_id === d.id)
      const openTasks = deptTasks.filter((t) => t.status === 'pending' || t.status === 'in_progress')
      const late = openTasks.filter((t) => t.planned_end && t.planned_end < today).length
      const quantity = openTasks.reduce((s, t) => s + t.quantity, 0)
      const done = openTasks.reduce((s, t) => s + t.done, 0)
      const pct = quantity > 0 ? Math.round((done / quantity) * 100) : 0
      const t = late > 0 ? 'red' : openTasks.length > 0 ? 'amber' : 'emerald'
      return { dept: d, people, hod, open: openTasks.length, late, quantity, done, pct, tone: tone[t], mine: me?.department_id === d.id }
    })
    .sort((a, b) => Number(b.mine) - Number(a.mine) || b.late - a.late || b.open - a.open)

  if (!departments || departments.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-stone-300 bg-white px-6 py-10 text-center text-sm text-stone-500">
        No departments yet. Create one in Admin → Departments.
      </div>
    )
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map((r, i) => (
        <div
          key={r.dept.id}
          className={`animate-rise animate-rise-${Math.min(i, 3)} rounded-lg border bg-white p-4 transition hover:-translate-y-0.5 hover:shadow-md ${r.tone.ring} ${r.mine ? 'ring-2 ring-brand-400 ring-offset-1' : ''}`}
        >
          <div className="flex items-center gap-2">
            <span className="font-medium text-stone-900">{r.dept.name}</span>
            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-stone-500">
              {r.dept.code}
            </span>
            {r.mine && <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[10px] font-semibold text-brand-800">Your dept</span>}
            <span className={`ml-auto rounded-full px-2 py-0.5 text-[10px] font-semibold ${r.tone.chip}`}>{r.tone.label}</span>
          </div>

          <div className="mt-3 flex items-center gap-2">
            {r.hod ? (
              <>
                <span className="grid h-7 w-7 place-items-center rounded-full bg-stone-900 text-[10px] font-bold text-white">
                  {initials(r.hod)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-stone-900">{r.hod.full_name ?? r.hod.email}</p>
                  <p className="text-[11px] text-stone-500">{ROLE_LABELS[r.hod.role]} · HOD</p>
                </div>
              </>
            ) : (
              <p className="text-xs text-stone-400">No department head assigned</p>
            )}
            <span className="ml-auto text-xs text-stone-500">{r.people.length} member{r.people.length === 1 ? '' : 's'}</span>
          </div>

          <div className="mt-3">
            <div className="flex items-baseline justify-between text-xs">
              <span className="text-stone-500">Progress</span>
              <span className="font-medium tabular-nums text-stone-700">{r.done}/{r.quantity || 0} · {r.pct}%</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-stone-200">
              <div className={`h-full rounded-full transition-all duration-500 ${r.tone.bar}`} style={{ width: `${r.pct}%` }} />
            </div>
          </div>

          <div className="mt-3 flex gap-4 text-xs">
            <span className="text-stone-600"><span className="font-semibold tabular-nums text-stone-900">{r.open}</span> open</span>
            <span className={r.late > 0 ? 'text-red-600' : 'text-stone-400'}>
              <span className="font-semibold tabular-nums">{r.late}</span> late
            </span>
            <span className="ml-auto text-stone-400">{r.dept.daily_capacity_units} u/day capacity</span>
          </div>
        </div>
      ))}
    </div>
  )
}
