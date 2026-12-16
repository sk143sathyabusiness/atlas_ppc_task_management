import { addWorkdays, dateKey, isWorkday, workdaysBetween, type CalendarRow } from './workday'

export type RiskLevel = 'on_track' | 'at_risk' | 'late'

export interface LoadTask {
  department_id: string
  quantity: number
  done: number
  planned_end: Date
}

export interface LoadRow {
  date: string
  units: number
  capacity: number
}

export function computeEta(
  quantity: number,
  done: number,
  velocityPerWorkday: number,
  cal: CalendarRow[],
  today: Date,
): Date | null {
  const remaining = quantity - done
  if (remaining <= 0) return new Date(today)
  if (!Number.isFinite(velocityPerWorkday) || velocityPerWorkday <= 0) return null
  return addWorkdays(today, Math.ceil(remaining / velocityPerWorkday), cal)
}

export function classifyRisk(eta: Date | null, plannedEnd: Date, today: Date): RiskLevel {
  if (plannedEnd < today) return 'late'
  if (eta && eta > plannedEnd) return 'at_risk'
  return 'on_track'
}

export function departmentLoad(
  tasks: LoadTask[],
  deptCapacity: Record<string, number>,
  cal: CalendarRow[],
  from: Date,
  days: number,
): LoadRow[] {
  const window: Date[] = []
  for (let i = 0; i < days; i++) {
    const d = new Date(from)
    d.setDate(d.getDate() + i)
    if (isWorkday(d, cal)) window.push(d)
  }
  if (window.length === 0) return []

  const unitsPerDay = new Map<string, number>()
  const deptsPerDay = new Map<string, Set<string>>()
  const add = (map: Map<string, number>, key: string, v: number) => map.set(key, (map.get(key) ?? 0) + v)
  const addDept = (key: string, dept: string) => {
    const set = deptsPerDay.get(key) ?? new Set<string>()
    set.add(dept)
    deptsPerDay.set(key, set)
  }

  for (const task of tasks) {
    const remaining = task.quantity - task.done
    if (remaining <= 0) continue

    if (task.planned_end < from) {
      const key = dateKey(window[0])
      add(unitsPerDay, key, remaining)
      addDept(key, task.department_id)
      continue
    }

    const dayAfterEnd = new Date(task.planned_end)
    dayAfterEnd.setDate(dayAfterEnd.getDate() + 1)
    const span = Math.max(1, workdaysBetween(from, dayAfterEnd, cal))
    const perDay = remaining / span
    for (const d of window) {
      if (d > task.planned_end) break
      if (!isWorkday(d, cal)) continue
      const key = dateKey(d)
      add(unitsPerDay, key, perDay)
      addDept(key, task.department_id)
    }
  }

  return window.map((d) => {
    const key = dateKey(d)
    const capacity = [...(deptsPerDay.get(key) ?? [])].reduce(
      (sum, dept) => sum + (deptCapacity[dept] ?? 0),
      0,
    )
    return {
      date: key,
      units: Math.round(unitsPerDay.get(key) ?? 0),
      capacity,
    }
  })
}
