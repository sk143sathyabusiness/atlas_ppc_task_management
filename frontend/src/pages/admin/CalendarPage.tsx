import { useState } from 'react'
import { useCalendar, useClearWorkday, useSetWorkday } from '../../hooks/useCalendar'
import { useMyPermissions } from '../../hooks/usePermissions'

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

function keyOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function labelOf(key: string): string {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function CalendarPage() {
  const [anchor, setAnchor] = useState(() => new Date())
  const [selected, setSelected] = useState<string | null>(null)
  const [mode, setMode] = useState<'working' | 'holiday'>('working')
  const [note, setNote] = useState('')
  const { data: calendar } = useCalendar()
  const { has } = useMyPermissions()
  const canManage = has('calendar.manage')
  const setWorkday = useSetWorkday()
  const clear = useClearWorkday()
  const byDate = new Map((calendar ?? []).map((r) => [r.date, r]))

  const year = anchor.getFullYear()
  const month = anchor.getMonth()
  const days = monthDays(year, month)
  const leading = days[0].getDay()
  const monthLabel = anchor.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`
  const overrides = (calendar ?? []).filter((r) => r.date.startsWith(monthPrefix))
  const todayKey = keyOf(new Date())

  function selectDay(d: Date) {
    const key = keyOf(d)
    const row = byDate.get(key)
    const weekend = d.getDay() === 0 || d.getDay() === 6
    setSelected(key)
    setMode(row ? (row.is_workday ? 'working' : 'holiday') : weekend ? 'holiday' : 'working')
    setNote(row?.note ?? '')
  }

  function save() {
    if (!selected) return
    setWorkday.mutate({ date: selected, is_workday: mode === 'working', note: note.trim() || null })
  }

  function clearSelected() {
    if (!selected) return
    clear.mutate(selected)
    setNote('')
  }

  const segment = (active: boolean, tone: 'working' | 'holiday') =>
    `rounded-lg px-3 py-2 text-sm font-medium transition ${
      active
        ? tone === 'working'
          ? 'bg-emerald-600 text-white shadow-sm'
          : 'bg-red-600 text-white shadow-sm'
        : 'border border-stone-300 bg-white text-stone-700 hover:bg-stone-50'
    }`

  return (
    <div className="max-w-4xl">
      <h1 className="mb-1 text-xl font-semibold tracking-tight">Working calendar</h1>
      <p className="mb-6 text-sm text-stone-500">
        Click any day to set it as a working day or a holiday. Weekends are holidays by default.
      </p>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="rounded-lg border border-stone-200 bg-white p-5">
          <div className="mb-4 flex items-center gap-3">
            <button
              type="button"
              onClick={() => setAnchor(new Date(year, month - 1, 1))}
              className="rounded-lg border border-stone-300 px-3 py-1 text-sm hover:bg-stone-100"
              aria-label="Previous month"
            >
              ←
            </button>
            <span className="text-sm font-semibold">{monthLabel}</span>
            <button
              type="button"
              onClick={() => setAnchor(new Date(year, month + 1, 1))}
              className="rounded-lg border border-stone-300 px-3 py-1 text-sm hover:bg-stone-100"
              aria-label="Next month"
            >
              →
            </button>
            <button
              type="button"
              onClick={() => setAnchor(new Date())}
              className="ml-auto rounded-lg border border-stone-300 px-3 py-1 text-xs text-stone-600 hover:bg-stone-100"
            >
              Today
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium uppercase tracking-wide text-stone-400">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1">{w}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: leading }).map((_, i) => (
              <div key={`lead-${i}`} />
            ))}
            {days.map((d) => {
              const key = keyOf(d)
              const row = byDate.get(key)
              const weekend = d.getDay() === 0 || d.getDay() === 6
              const workday = row ? row.is_workday : !weekend
              const isSelected = selected === key
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => selectDay(d)}
                  aria-pressed={isSelected}
                  className={`relative flex h-16 flex-col items-center justify-center rounded-lg border text-sm transition ${
                    workday
                      ? 'border-stone-200 bg-white text-stone-900 hover:border-brand-400'
                      : 'border-stone-100 bg-stone-100 text-stone-500 hover:border-red-300'
                  } ${row ? (row.is_workday ? 'ring-1 ring-brand-400' : 'bg-red-50/70 ring-1 ring-red-300') : ''} ${
                    isSelected ? 'border-brand-600 ring-2 ring-brand-600' : ''
                  } ${key === todayKey ? 'font-bold' : ''}`}
                >
                  <span className="tabular-nums">{d.getDate()}</span>
                  {row ? (
                    <span className={`mt-0.5 text-[10px] font-medium ${row.is_workday ? 'text-brand-700' : 'text-red-600'}`}>
                      {row.is_workday ? 'working' : 'holiday'}
                    </span>
                  ) : (
                    weekend && <span className="mt-0.5 text-[10px] text-stone-400">off</span>
                  )}
                  {key === todayKey && (
                    <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-brand-500" aria-hidden="true" />
                  )}
                </button>
              )
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3 text-[11px] text-stone-500">
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm border border-stone-300 bg-white" /> working day</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-stone-100" /> weekend / holiday</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-red-50 ring-1 ring-red-300" /> holiday override</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-white ring-1 ring-brand-400" /> working override</span>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-lg border border-stone-200 bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Selected day</p>
            {selected ? (
              <>
                <p className="mt-1 text-sm font-semibold text-stone-900">{labelOf(selected)}</p>

                <div className="mt-4 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Day type">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={mode === 'working'}
                    onClick={() => setMode('working')}
                    className={segment(mode === 'working', 'working')}
                  >
                    Working day
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={mode === 'holiday'}
                    onClick={() => setMode('holiday')}
                    className={segment(mode === 'holiday', 'holiday')}
                  >
                    Holiday
                  </button>
                </div>

                <label htmlFor="day-note" className="mt-4 block text-sm font-medium text-stone-700">
                  Note (optional)
                </label>
                <input
                  id="day-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Diwali, maintenance shutdown"
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-500 transition focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                />

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={save}
                    disabled={setWorkday.isPending || !canManage}
                    className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-800 active:scale-[0.98] disabled:opacity-60"
                  >
                    {setWorkday.isPending ? 'Saving…' : 'Save day'}
                  </button>
                  {byDate.has(selected) && (
                    <button
                      type="button"
                      onClick={clearSelected}
                      disabled={clear.isPending || !canManage}
                      className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 transition hover:bg-stone-50 active:scale-[0.98] disabled:opacity-60"
                    >
                      Clear override
                    </button>
                  )}
                </div>
                {!canManage && (
                  <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    You can view the calendar but not change it (calendar.manage right is required).
                  </p>
                )}
                <p className="mt-3 text-xs text-stone-500">
                  Weekends count as holidays unless you mark them as working.
                </p>
              </>
            ) : (
              <p className="mt-2 text-sm text-stone-500">Pick a day on the calendar to set it as working or holiday.</p>
            )}
          </div>

          <div className="overflow-hidden rounded-lg border border-stone-200 bg-white">
            <div className="flex items-center justify-between border-b border-stone-200 px-4 py-2.5">
              <span className="text-sm font-semibold text-stone-900">Overrides this month</span>
              <span className="text-xs tabular-nums text-stone-500">{overrides.length}</span>
            </div>
            <ul className="max-h-64 divide-y divide-stone-100 overflow-y-auto">
              {overrides.length === 0 && (
                <li className="px-4 py-4 text-sm text-stone-500">
                  No overrides yet. Weekends are holidays automatically.
                </li>
              )}
              {overrides.map((r) => (
                <li key={r.date} className="flex items-center gap-2 px-4 py-2">
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      r.is_workday ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'
                    }`}
                  >
                    {r.is_workday ? 'Working' : 'Holiday'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const [y, m, d] = r.date.split('-').map(Number)
                      selectDay(new Date(y, m - 1, d))
                    }}
                    className="min-w-0 truncate text-left text-sm text-stone-700 hover:underline"
                  >
                    {labelOf(r.date)}
                    {r.note && <span className="ml-1 text-xs text-stone-500">· {r.note}</span>}
                  </button>
                  <button
                    type="button"
                    onClick={() => clear.mutate(r.date)}
                    className="ml-auto shrink-0 text-xs text-red-600 hover:underline"
                  >
                    remove
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}
