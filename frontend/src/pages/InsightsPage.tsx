import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useCalendar } from '../hooks/useCalendar'
import { useDepartments } from '../hooks/useDepartments'
import { useTasks } from '../hooks/useTasks'
import { PpcFeedback } from '../components/PpcFeedback'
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

const riskStyle: Record<RiskLevel, { label: string; badge: string }> = {
  late: { label: 'Late', badge: 'bg-red-100 text-red-700' },
  at_risk: { label: 'At risk', badge: 'bg-brand-100 text-brand-800' },
  on_track: { label: 'On track', badge: 'bg-emerald-100 text-emerald-800' },
}

export function InsightsPage() {
  const { data: tasks } = useTasks()
  const { data: departments } = useDepartments()
  const { data: calendar } = useCalendar()
  const { data: progress } = useRecentProgress()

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

  return (
    <div className="space-y-8">
      <div>
        <h1 className="mb-1 text-xl font-semibold tracking-tight">Insights</h1>
        <p className="text-sm text-stone-500">
          Predictions from the last 14 days of reported progress. No progress data means no signal, not a guarantee.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-stone-200 bg-white p-5">
          <p className="text-sm text-stone-500">Late</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums text-red-600">{late}</p>
        </div>
        <div className="rounded-lg border border-stone-200 bg-white p-5">
          <p className="text-sm text-stone-500">At risk</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums text-brand-600">{atRisk}</p>
        </div>
        <div className="rounded-lg border border-stone-200 bg-white p-5">
          <p className="text-sm text-stone-500">Open tasks</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums text-stone-900">{rows.length}</p>
        </div>
      </div>

      {(late > 0 || atRisk > 0) && (
        <PpcFeedback
          state={late > 0 ? 'overdue' : 'at-risk'}
          compact
          message={
            late > 0
              ? `${late} task${late === 1 ? '' : 's'} past the planned end and ${atRisk} at risk. Review the plan below.`
              : `${atRisk} task${atRisk === 1 ? '' : 's'} forecast to miss the planned end.`
          }
        />
      )}

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-stone-500">Task forecast</h2>
        <div className="overflow-hidden rounded-lg border border-stone-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-4 py-3 font-medium">Task</th>
                <th className="px-4 py-3 font-medium">Velocity</th>
                <th className="px-4 py-3 font-medium">ETA</th>
                <th className="px-4 py-3 font-medium">Planned end</th>
                <th className="px-4 py-3 font-medium">Risk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map(({ task, velocity, eta, risk }) => (
                <tr key={task.id}>
                  <td className="px-4 py-3">
                    <span className="font-medium text-stone-900">{task.title}</span>
                    <span className="ml-2 text-xs text-stone-500">{task.departments?.name}</span>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-stone-700">
                    {velocity > 0 ? `${velocity.toFixed(1)} u/day` : '—'}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-stone-700">
                    {eta ? eta.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : 'unknown'}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-stone-700">{task.planned_end ?? '—'}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${riskStyle[risk].badge}`}>
                      {riskStyle[risk].label}
                    </span>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-stone-500">No open tasks.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-stone-500">
          Department workload, next 2 workweeks
        </h2>
        <div className="rounded-lg border border-stone-200 bg-white p-4">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={load}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e4e4e7" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} tickFormatter={(d: string) => d.slice(5)} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="capacity" name="Capacity (units)" fill="#e4e4e7" radius={[4, 4, 0, 0]} />
              <Bar dataKey="units" name="Committed (units)" fill="#d97706" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  )
}
