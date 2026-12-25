export interface CalendarRow {
  date: string // YYYY-MM-DD
  is_workday: boolean
}

export function dateKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function todayInTz(tz = 'Asia/Kolkata'): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  const [y, m, d] = parts.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function isWorkday(date: Date, cal: CalendarRow[]): boolean {
  const row = cal.find((r) => r.date === dateKey(date))
  if (row) return row.is_workday // explicit override wins (Sunday can be marked working)
  const dow = date.getDay()
  return dow !== 0 && dow !== 6 // Sunday and Saturday are off by default
}

export function addWorkdays(from: Date, n: number, cal: CalendarRow[]): Date {
  if (n === 0) return new Date(from)
  const step = n > 0 ? 1 : -1
  const cursor = new Date(from)
  let remaining = Math.abs(n)
  while (remaining > 0) {
    cursor.setDate(cursor.getDate() + step)
    if (isWorkday(cursor, cal)) remaining--
  }
  return cursor
}

export function workdaysBetween(a: Date, b: Date, cal: CalendarRow[]): number {
  const sign = b >= a ? 1 : -1
  const start = sign === 1 ? a : b
  const end = sign === 1 ? b : a
  let count = 0
  const cursor = new Date(start)
  while (cursor < end) {
    if (isWorkday(cursor, cal)) count++
    cursor.setDate(cursor.getDate() + 1)
  }
  return count * sign
}
