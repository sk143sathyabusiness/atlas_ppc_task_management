import { describe, expect, it } from 'vitest'
import type { CalendarRow } from '../src/lib/workday'
import { classifyRisk, computeEta, departmentLoad } from '../src/lib/forecast'

const D = (y: number, m: number, d: number) => new Date(y, m - 1, d)
const MON = D(2026, 12, 14)
const FRI = D(2026, 12, 18)
const noCal: CalendarRow[] = []

describe('computeEta', () => {
  it('is today when the task is already complete', () => {
    expect(computeEta(100, 100, 0, noCal, MON)).toEqual(MON)
  })

  it('is null for a cold start with no velocity', () => {
    expect(computeEta(100, 0, 0, noCal, MON)).toBeNull()
  })

  it('is null for non-finite velocity', () => {
    expect(computeEta(100, 0, Number.NaN, noCal, MON)).toBeNull()
  })

  it('advances ceil(remaining / velocity) workdays, skipping the weekend', () => {
    expect(computeEta(100, 0, 30, noCal, MON)).toEqual(D(2026, 12, 18)) // ceil(100/30)=4 workdays from Mon -> Fri
  })

  it('respects calendar holidays', () => {
    const cal: CalendarRow[] = [{ date: '2026-12-15', is_workday: false }]
    expect(computeEta(100, 0, 30, cal, MON)).toEqual(D(2026, 12, 21)) // Tue is a holiday -> Mon
  })
})

describe('classifyRisk', () => {
  it('is late when the planned end has already passed', () => {
    expect(classifyRisk(null, D(2026, 12, 11), MON)).toBe('late')
  })

  it('is at_risk when the ETA overshoots the planned end', () => {
    expect(classifyRisk(D(2026, 12, 22), FRI, MON)).toBe('at_risk')
  })

  it('is on_track when the ETA meets the planned end', () => {
    expect(classifyRisk(FRI, FRI, MON)).toBe('on_track')
  })

  it('is on_track (no signal) when the ETA is unknown and the deadline is future', () => {
    expect(classifyRisk(null, FRI, MON)).toBe('on_track')
  })
})

describe('departmentLoad', () => {
  const capacity = { A: 100, B: 50 }

  it('spreads each task over its remaining workdays and sums capacity per workday', () => {
    const rows = departmentLoad(
      [
        { department_id: 'A', quantity: 100, done: 0, planned_end: FRI },
        { department_id: 'A', quantity: 50, done: 0, planned_end: D(2026, 12, 15) },
      ],
      capacity,
      noCal,
      MON,
      7,
    )
    expect(rows.map((r) => r.units)).toEqual([45, 45, 20, 20, 20])
    expect(rows[0].capacity).toBe(100)
  })

  it('puts overdue backlog on the first workday and can exceed capacity', () => {
    const rows = departmentLoad(
      [{ department_id: 'B', quantity: 60, done: 0, planned_end: D(2026, 12, 11) }],
      capacity,
      noCal,
      MON,
      7,
    )
    expect(rows[0].units).toBe(60)
    expect(rows[0].capacity).toBe(50)
  })

  it('omits tasks that are already complete', () => {
    const rows = departmentLoad(
      [{ department_id: 'A', quantity: 10, done: 10, planned_end: FRI }],
      capacity,
      noCal,
      MON,
      7,
    )
    expect(rows.every((r) => r.units === 0)).toBe(true)
  })
})
