import { useDepartments } from '../hooks/useDepartments'
import { useProfiles } from '../hooks/useProfiles'
import { useProfile } from '../hooks/useProfile'
import { useTasks } from '../hooks/useTasks'
import { initialsOf, ROLE_LABELS } from '../lib/roles'
import type { Profile } from '../lib/types'
import { Avatar, ProgressBar } from './ui'
import { Icon } from './icons'

const tone = {
  red: { ring: 'border-rose-200', bar: 'rose' as const, chip: 'bg-rose-100 text-rose-700', label: 'Behind', icon: 'alert' as const },
  amber: { ring: 'border-brand-200', bar: 'brand' as const, chip: 'bg-brand-100 text-brand-800', label: 'In production', icon: 'activity' as const },
  emerald: { ring: 'border-emerald-200', bar: 'emerald' as const, chip: 'bg-emerald-100 text-emerald-800', label: 'Clear', icon: 'checkCircle' as const },
}

function lead(people: Profile[]): Profile | undefined {
  return people.find((p) => p.role === 'hod') ?? people.find((p) => p.role === 'management')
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
      const head = lead(people)
      const deptTasks = (tasks ?? []).filter((t) => t.department_id === d.id)
      const openTasks = deptTasks.filter((t) => t.status === 'pending' || t.status === 'in_progress')
      const late = openTasks.filter((t) => t.planned_end && t.planned_end < today).length
      const quantity = openTasks.reduce((s, t) => s + t.quantity, 0)
      const done = openTasks.reduce((s, t) => s + t.done, 0)
      const pct = quantity > 0 ? Math.round((done / quantity) * 100) : 0
      const t = late > 0 ? 'red' : openTasks.length > 0 ? 'amber' : 'emerald'
      return { dept: d, people, head, open: openTasks.length, late, quantity, done, pct, tone: tone[t], mine: me?.department_id === d.id }
    })
    .sort((a, b) => Number(b.mine) - Number(a.mine) || b.late - a.late || b.open - a.open)

  if (!departments || departments.length === 0) {
    return (
      <div className="card flex flex-col items-center px-6 py-10 text-center text-sm text-stone-500">
        <Icon name="building" size={22} className="mb-2 text-stone-300" />
        No departments yet. Create one in Admin → Departments.
      </div>
    )
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map((r, i) => (
        <div
          key={r.dept.id}
          className={`card card-lift animate-rise delay-${Math.min(i + 1, 6)} relative overflow-hidden p-4 ${
            r.mine ? 'border-brand-300 ring-2 ring-brand-200' : ''
          }`}
        >
          <div className={`absolute inset-x-0 top-0 h-0.5 ${r.late > 0 ? 'bg-rose-500' : r.open > 0 ? 'bg-brand-500' : 'bg-emerald-500'}`} />
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-stone-900 text-[10px] font-bold uppercase tracking-wide text-white">
              {r.dept.code.slice(0, 3)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-stone-900">{r.dept.name}</p>
              <p className="text-[11px] text-stone-500">{r.people.length} member{r.people.length === 1 ? '' : 's'}</p>
            </div>
            {r.mine && <span className="chip bg-brand-100 text-brand-800">Your dept</span>}
            <span className={`chip ${r.tone.chip}`}>
              <Icon name={r.tone.icon} size={10} /> {r.tone.label}
            </span>
          </div>

          <div className="mt-3 flex items-center gap-2">
            {r.head ? (
              <>
                <Avatar initials={initialsOf(r.head.full_name, r.head.email)} seed={r.head.id} size="sm" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-stone-900">{r.head.full_name ?? r.head.email}</p>
                  <p className="text-[11px] text-stone-500">{ROLE_LABELS[r.head.role]} · leads</p>
                </div>
              </>
            ) : (
              <p className="text-xs text-stone-400">No department head assigned</p>
            )}
          </div>

          <div className="mt-3">
            <div className="flex items-baseline justify-between text-xs">
              <span className="text-stone-500">Open work progress</span>
              <span className="font-medium tabular-nums text-stone-700">
                {r.done.toLocaleString('en-IN')}/{r.quantity.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="mt-1.5">
              <ProgressBar value={r.pct} tone={r.tone.bar} size="sm" showLabel />
            </div>
          </div>

          <div className="mt-3 flex items-center gap-3 border-t border-stone-100 pt-2.5 text-[11px]">
            <span className="text-stone-600">
              <span className="font-semibold tabular-nums text-stone-900">{r.open}</span> open
            </span>
            <span className={r.late > 0 ? 'font-medium text-rose-600' : 'text-stone-400'}>
              <span className="font-semibold tabular-nums">{r.late}</span> late
            </span>
            <span className="ml-auto text-stone-400">{r.dept.daily_capacity_units.toLocaleString('en-IN')} u/day</span>
          </div>
        </div>
      ))}
    </div>
  )
}
