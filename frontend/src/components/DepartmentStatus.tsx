import { useDepartments } from '../hooks/useDepartments'
import { useProfile } from '../hooks/useProfile'
import { useTasks } from '../hooks/useTasks'
import { departmentVisual, ppcAssetUrl } from '../lib/ppcVisual'
import { ProgressBar } from './ui'
import { Icon } from './icons'

const tone = {
  red: { bar: 'rose' as const, chip: 'bg-rose-100 text-rose-700', label: 'Behind' },
  amber: { bar: 'brand' as const, chip: 'bg-brand-100 text-brand-800', label: 'In production' },
  emerald: { bar: 'emerald' as const, chip: 'bg-emerald-100 text-emerald-800', label: 'Clear' },
}

export function DepartmentStatus() {
  const { data: departments } = useDepartments()
  const { data: tasks } = useTasks()
  const { data: me } = useProfile()
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })

  const rows = (departments ?? [])
    .map((d) => {
      const deptTasks = (tasks ?? []).filter((t) => t.department_id === d.id)
      const openTasks = deptTasks.filter((t) => t.status === 'pending' || t.status === 'in_progress')
      const late = openTasks.filter((t) => t.planned_end && t.planned_end < today).length
      const quantity = openTasks.reduce((s, t) => s + t.quantity, 0)
      const done = openTasks.reduce((s, t) => s + t.done, 0)
      const pct = quantity > 0 ? Math.round((done / quantity) * 100) : 0
      const t = late > 0 ? 'red' : openTasks.length > 0 ? 'amber' : 'emerald'
      const art = departmentVisual(d.name, d.code)
      return {
        dept: d,
        art,
        open: openTasks.length,
        late,
        pct,
        tone: tone[t],
        mine: me?.department_id === d.id,
      }
    })
    .sort((a, b) => Number(b.mine) - Number(a.mine) || b.late - a.late || b.open - a.open)

  if (!departments || departments.length === 0) {
    return (
      <div className="card flex items-center gap-2 px-4 py-6 text-sm text-stone-500">
        <Icon name="building" size={18} className="text-stone-300" />
        No departments yet. Create one in Admin → Departments.
      </div>
    )
  }

  return (
    <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
      {rows.map((r, i) => (
        <div
          key={r.dept.id}
          className={`card card-lift animate-rise relative overflow-hidden p-3 ${
            i < 4 ? `delay-${i + 1}` : ''
          } ${r.mine ? 'ring-2 ring-brand-300' : ''}`}
        >
          <div className="flex items-center gap-2">
            {r.art ? (
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-stone-50 ring-1 ring-stone-100">
                <img src={ppcAssetUrl(r.art)} alt="" width={34} height={26} className="h-7 w-auto" />
              </span>
            ) : (
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-stone-900 text-[10px] font-bold uppercase tracking-wide text-white">
                {r.dept.code.slice(0, 3)}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-stone-900">{r.dept.name}</p>
              <p className="text-[10px] tabular-nums text-stone-500">
                {r.open} open{r.late > 0 && <span className="font-medium text-rose-600"> · {r.late} late</span>}
              </p>
            </div>
          </div>

          <div className="mt-2.5">
            <ProgressBar value={r.pct} tone={r.tone.bar} size="sm" showLabel />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[10px] text-stone-400">
            <span className={`chip px-1.5 py-px text-[9px] ${r.tone.chip}`}>{r.tone.label}</span>
            <span className="tabular-nums">{(r.dept.daily_capacity_units ?? 0).toLocaleString('en-IN')} u/day</span>
          </div>
        </div>
      ))}
    </div>
  )
}
