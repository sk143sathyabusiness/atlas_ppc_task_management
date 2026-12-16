import { useState } from 'react'
import { useCalendar, useClearWorkday, useSetWorkday } from '../../hooks/useCalendar'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function monthDays(year: number, month: number): Date[] {
  const days: Date[] = []
  const d = new Date(year, month, 1)
  while (d.getMonth() === month) {
    days.push(new Date(d))
    d.setDate(d.getDate() + 1)
  }
  return days
}

export function CalendarPage() {
  const [anchor, setAnchor] = useState(() => new Date())
  const { data: calendar } = useCalendar()
  const setWorkday = useSetWorkday()
  const clear = useClearWorkday()
  const byDate = new Map((calendar ?? []).map((r) => [r.date, r]))

  const year = anchor.getFullYear()
  const month = anchor.getMonth()
  const days = monthDays(year, month)
  const leading = days[0].getDay()
  const monthLabel = anchor.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })

  return (
    <div className="max-w-3xl">
      <h1 className="mb-1 text-xl font-semibold tracking-tight">Working calendar</h1>
      <p className="mb-6 text-sm text-stone-500">
        Weekends are non-working by default. Click a day to override it (holiday on a weekday, or a working Saturday).
      </p>

      <div className="rounded-lg border border-stone-200 bg-white p-5">
        <div className="mb-4 flex items-center gap-3">
          <button type="button" onClick={() => setAnchor(new Date(year, month - 1, 1))} className="rounded-lg border border-stone-300 px-3 py-1 text-sm hover:bg-stone-100">←</button>
          <span className="text-sm font-semibold">{monthLabel}</span>
          <button type="button" onClick={() => setAnchor(new Date(year, month + 1, 1))} className="rounded-lg border border-stone-300 px-3 py-1 text-sm hover:bg-stone-100">→</button>
          <span className="ml-auto text-xs text-stone-500">Click: toggle · Right-click: clear override</span>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium uppercase tracking-wide text-stone-400">
          {WEEKDAYS.map((w) => <div key={w} className="py-1">{w}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: leading }).map((_, i) => <div key={`lead-${i}`} />)}
          {days.map((d) => {
            const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
            const row = byDate.get(key)
            const weekend = d.getDay() === 0 || d.getDay() === 6
            const workday = row ? row.is_workday : !weekend
            return (
              <button
                key={key}
                type="button"
                onClick={() => setWorkday.mutate({ date: key, is_workday: !workday, note: row?.note ?? null })}
                onContextMenu={(e) => {
                  e.preventDefault()
                  if (row) clear.mutate(key)
                }}
                className={`flex h-16 flex-col items-center justify-center rounded-lg border text-sm transition ${
                  workday
                    ? 'border-stone-200 bg-white text-stone-900 hover:border-brand-400'
                    : 'border-stone-100 bg-stone-100 text-stone-400'
                } ${row ? 'ring-1 ring-brand-400' : ''}`}
              >
                <span className="tabular-nums">{d.getDate()}</span>
                {row && (
                  <span className={`mt-0.5 text-[10px] font-medium ${row.is_workday ? 'text-brand-700' : 'text-red-500'}`}>
                    {row.is_workday ? 'working' : 'holiday'}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
