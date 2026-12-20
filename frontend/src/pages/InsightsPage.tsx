import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useCalendar } from '../hooks/useCalendar'
import { useDepartments } from '../hooks/useDepartments'
import { useTasks } from '../hooks/useTasks'
import { Icon } from '../components/icons'
import { Badge, EmptyState, PageHeader, ProgressBar, StatTile, Tabs } from '../components/ui'
import { supabase } from '../lib/supabase'
import { classifyRisk, computeEta, departmentLoad, type RiskLevel } from '../lib/forecast'
import { addWorkdays, workdaysBetween } from '../lib/workday'

function useRecentProgress() {
  return useQuery({
    queryKey: ['recent-progress'],
    queryFn: async () => {
      const since = new Date()
      since.setDate(since.getDate() - 14)
      const { data, error } = await supabase
        .from('task_progress')
        .select('task_id, delta_units, created_at')
        .gte('created_at', since.toISOString())
      if (error) throw error
      return data as { task_id: string; delta_units: number; created_at: string }[]
    },
  })
}

const riskStyle: Record<RiskLevel, { label: string; tone: 'rose' | 'amber' | 'emerald'; icon: 'alert' | 'clock' | 'checkCircle' }> = {
  late: { label: 'Late', tone: 'rose', icon: 'alert' },
  at_risk: { label: 'At risk', tone: 'amber', icon: 'clock' },
  on_track: { label: 'On track', tone: 'emerald', icon: 'checkCircle' },
}

type RiskFilter = 'all' | RiskLevel

export function InsightsPage() {
  const { data: tasks } = useTasks()
  const { data: departments } = useDepartments()
  const { data: calendar } = useCalendar()
  const { data: progress } = useRecentProgress()
  const [filter, setFilter] = useState<RiskFilter>('all')

  const { rows, load } = useMemo(() => {
    const today = new Date()
    const cal = calendar ?? []
    const open = (tasks ?? []).filter((t) => t.status !== 'completed' && t.status !== 'cancelled')
    const windowStart = new Date(today)
    windowStart.setDate(windowStart.getDate() - 14)
    const windowWorkdays = Math.max(1, workdaysBetween(windowStart, today, cal))

    const unitsByTask = new Map<string, number>()
    for (const p of progress ?? []) unitsByTask.set(p.task_id, (unitsByTask.get(p.task_id) ?? 0) + p.delta_units)

    const velocityByTask = new Map<string, number>()
    for (const [taskId, units] of unitsByTask) velocityByTask.set(taskId, units / windowWorkdays)

    const deptVelocities = new Map<string, number[]>()
    for (const t of open) {
      const v = velocityByTask.get(t.id)
      if (v && v > 0) deptVelocities.set(t.department_id, [...(deptVelocities.get(t.department_id) ?? []), v])
    }
    const deptAvg = new Map<string, number>()
    for (const [deptId, vs] of deptVelocities) deptAvg.set(deptId, vs.reduce((a, b) => a + b, 0) / vs.length)

    const rows = open.map((t) => {
      const velocity = velocityByTask.get(t.id) ?? deptAvg.get(t.department_id) ?? 0
      const eta = computeEta(t.quantity, t.done, velocity, cal, today)
      const risk = classifyRisk(eta, t.planned_end ? new Date(`${t.planned_end}T00:00:00`) : addWorkdays(today, 30, cal), today)
      return { task: t, velocity, eta, risk }
    })
    rows.sort((a, b) => {
      const order: Record<RiskLevel, number> = { late: 0, at_risk: 1, on_track: 2 }
      return order[a.risk] - order[b.risk] || a.task.priority - b.task.priority
    })

    const capacity: Record<string, number> = {}
    for (const d of departments ?? []) capacity[d.id] = d.daily_capacity_units
    const load = departmentLoad(
      open.map((t) => ({
        department_id: t.department_id,
        quantity: t.quantity,
        done: t.done,
        planned_end: t.planned_end ? new Date(`${t.planned_end}T00:00:00`) : addWorkdays(today, 7, cal),
      })),
      capacity,
      cal,
      today,
      14,
    )
    return { rows, load }
  }, [tasks, departments, progress, calendar])

  const late = rows.filter((r) => r.risk === 'late').length
  const atRisk = rows.filter((r) => r.risk === 'at_risk').length
  const onTrack = rows.filter((r) => r.risk === 'on_track').length
  const filtered = filter === 'all' ? rows : rows.filter((r) => r.risk === filter)

  const overloaded = load.filter((l) => l.capacity > 0 && l.units > l.capacity).length

  return (
    <div className="space-y-6">
      <PageHeader
        icon="insights"
        eyebrow="Forecasting"
        title="Insights"
        description="Predictions from the last 14 days of reported progress. No progress data means no signal, not a guarantee."
        actions={
          <Link to="/" className="btn btn-ghost btn-sm">
            <Icon name="chevronLeft" size={13} /> Back to tasks
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label="Late" value={late} hint="Past planned end" icon="alert" tone="rose" />
        <StatTile label="At risk" value={atRisk} hint="Forecast to miss" icon="clock" tone="brand" />
        <StatTile label="On track" value={onTrack} hint="Inside the plan" icon="checkCircle" tone="emerald" />
        <StatTile label="Overloaded days" value={overloaded} hint="Next 2 workweeks" icon="flame" tone={overloaded ? 'rose' : 'neutral'} />
      </div>

      {(late > 0 || atRisk > 0) && (
        <div className="animate-rise flex flex-wrap items-center gap-3 rounded-xl border border-brand-200 bg-brand-50/60 px-4 py-3">
          <img src="/ppc-assets/at-risk.svg" alt="" width={44} height={34} className="h-9 w-auto" />
          <p className="min-w-0 flex-1 text-sm text-brand-900">
            {late > 0
              ? `${late} task${late === 1 ? '' : 's'} past the planned end and ${atRisk} at risk. Review the plan below.`
              : `${atRisk} task${atRisk === 1 ? '' : 's'} forecast to miss the planned end.`}
          </p>
          {atRisk > 0 && (
            <button type="button" onClick={() => setFilter('at_risk')} className="btn btn-brand btn-sm">
              Show at risk
            </button>
          )}
        </div>
      )}

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold tracking-tight text-stone-900">Task forecast</h2>
          <Tabs
            tabs={[
              { id: 'all', label: 'All', count: rows.length },
              { id: 'late', label: 'Late', count: late },
              { id: 'at_risk', label: 'At risk', count: atRisk },
              { id: 'on_track', label: 'On track', count: onTrack },
            ]}
            value={filter}
            onChange={setFilter}
            size="sm"
          />
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            icon="checkCircle"
            title={filter === 'all' ? 'No open tasks' : `Nothing ${filter === 'late' ? 'late' : filter === 'at_risk' ? 'at risk' : 'on track'}`}
            description={filter === 'all' ? 'Create a task to start forecasting.' : 'Try a different filter.'}
            art={filter === 'on_track' ? '/ppc-assets/all-clear.svg' : undefined}
          />
        ) : (
          <div className="card overflow-hidden">
            <div className="scroll-thin overflow-x-auto">
              <table className="w-full min-w-[44rem] text-left text-sm">
                <thead>
                  <tr className="border-b border-stone-100 bg-stone-50/70">
                    {['Task', 'Velocity', 'ETA', 'Planned end', 'Risk'].map((h) => (
                      <th key={h} className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-stone-400">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filtered.map(({ task, velocity, eta, risk }) => (
                    <tr key={task.id} className="transition hover:bg-stone-50/70">
                      <td className="px-4 py-3">
                        <Link to={`/tasks/${task.id}`} className="font-medium text-stone-900 hover:underline">{task.title}</Link>
                        <span className="ml-2 text-xs text-stone-500">{task.departments?.name}</span>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-stone-700">
                        {velocity > 0 ? `${velocity.toFixed(1)} u/day` : <span className="text-stone-400">no signal</span>}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-stone-700">
                        {eta ? eta.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : <span className="text-stone-400">unknown</span>}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-stone-700">{task.planned_end ?? '—'}</td>
                      <td className="px-4 py-3">
                        <Badge tone={riskStyle[risk].tone} dot>
                          {riskStyle[risk].label}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-stone-900">Department workload</h2>
            <p className="mt-0.5 text-xs text-stone-500">Committed units against capacity, next 2 workweeks.</p>
          </div>
          <div className="flex gap-3 text-[11px] text-stone-500">
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-stone-300" /> Capacity</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-brand-500" /> Committed</span>
          </div>
        </div>
        <div className="card p-4">
          {load.length === 0 ? (
            <p className="py-10 text-center text-sm text-stone-500">No workdays in the next two weeks.</p>
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={load} barGap={2}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(d: string) => d.slice(5)} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{ borderRadius: 12, border: '1px solid #e7e5e4', fontSize: 12 }}
                  labelFormatter={(d) => `Date ${String(d)}`}
                />
                <Bar dataKey="capacity" name="Capacity (units)" fill="#e7e5e4" radius={[4, 4, 0, 0]} />
                <Bar dataKey="units" name="Committed (units)" fill="#e0a020" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
        {overloaded > 0 && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-rose-600">
            <Icon name="alert" size={13} /> {overloaded} day{overloaded === 1 ? '' : 's'} exceed available capacity — rebalance or extend the plan.
          </p>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold tracking-tight text-stone-900">Department progress</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(departments ?? []).map((d) => {
            const deptRows = rows.filter((r) => r.task.department_id === d.id)
            const total = deptRows.reduce((s, r) => s + r.task.quantity, 0)
            const done = deptRows.reduce((s, r) => s + r.task.done, 0)
            const pct = total > 0 ? Math.round((done / total) * 100) : 0
            const lateCount = deptRows.filter((r) => r.risk === 'late').length
            return (
              <div key={d.id} className="card p-4">
                <div className="flex items-center gap-2">
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-stone-900 text-[9px] font-bold uppercase text-white">
                    {d.code.slice(0, 3)}
                  </span>
                  <p className="min-w-0 flex-1 truncate text-sm font-medium text-stone-900">{d.name}</p>
                  {lateCount > 0 && <Badge tone="rose">{lateCount} late</Badge>}
                </div>
                <div className="mt-3">
                  <ProgressBar value={pct} tone={lateCount ? 'rose' : 'brand'} size="sm" showLabel />
                </div>
                <p className="mt-1.5 text-[11px] text-stone-500">
                  {done.toLocaleString('en-IN')} / {total.toLocaleString('en-IN')} units · {deptRows.length} open task{deptRows.length === 1 ? '' : 's'}
                </p>
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
