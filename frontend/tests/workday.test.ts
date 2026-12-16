import { describe, expect, it } from 'vitest'
import { addWorkdays, isWorkday, workdaysBetween, type CalendarRow } from '../src/lib/workday'

const D = (y: number, m: number, d: number) => new Date(y, m - 1, d)

const calendar: CalendarRow[] = [
  { date: '2026-12-19', is_workday: true }, // Saturday made a workday
  { date: '2026-12-21', is_workday: false }, // Monday holiday
]

describe('isWorkday', () => {
  it('treats Mon-Fri as workdays by default', () => {
    expect(isWorkday(D(2026, 12, 14), [])).toBe(true) // Monday
  })

  it('treats Sat/Sun as non-workdays by default', () => {
    expect(isWorkday(D(2026, 12, 12), [])).toBe(false) // Saturday
    expect(isWorkday(D(2026, 12, 13), [])).toBe(false) // Sunday
  })

  it('lets calendar rows override the default', () => {
    expect(isWorkday(D(2026, 12, 19), calendar)).toBe(true) // Saturday -> workday
    expect(isWorkday(D(2026, 12, 21), calendar)).toBe(false) // Monday -> holiday
  })
})

describe('addWorkdays', () => {
  it('returns the same date for n = 0', () => {
    expect(addWorkdays(D(2026, 12, 16), 0, [])).toEqual(D(2026, 12, 16))
  })

  it('skips weekends', () => {
    expect(addWorkdays(D(2026, 12, 18), 1, [])).toEqual(D(2026, 12, 21)) // Fri + 1 = Mon
  })

  it('skips holidays from the calendar', () => {
    expect(addWorkdays(D(2026, 12, 18), 1, [{ date: '2026-12-21', is_workday: false }])).toEqual(D(2026, 12, 22)) // Fri + 1 skips holiday Mon -> Tue
  })

  it('counts a Saturday that is marked as a workday', () => {
    expect(addWorkdays(D(2026, 12, 18), 1, [{ date: '2026-12-19', is_workday: true }])).toEqual(D(2026, 12, 19))
  })

  it('supports negative n', () => {
    expect(addWorkdays(D(2026, 12, 21), -1, [])).toEqual(D(2026, 12, 18)) // Mon - 1 = Fri
  })
})

describe('workdaysBetween', () => {
  it('counts workdays in [a, b)', () => {
    expect(workdaysBetween(D(2026, 12, 14), D(2026, 12, 21), [])).toBe(5) // Mon -> next Mon
  })

  it('is zero for the same day', () => {
    expect(workdaysBetween(D(2026, 12, 14), D(2026, 12, 14), [])).toBe(0)
  })

  it('is negative when b < a', () => {
    expect(workdaysBetween(D(2026, 12, 21), D(2026, 12, 14), [])).toBe(-5)
  })

  it('respects calendar overrides', () => {
    expect(workdaysBetween(D(2026, 12, 14), D(2026, 12, 22), calendar)).toBe(6) // 5 default + 1 Saturday workday - 1 holiday
  })
})
