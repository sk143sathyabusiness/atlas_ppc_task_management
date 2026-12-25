import { useState } from 'react'
import { useCalendar, useClearWorkday, useSetWorkday } from '../../hooks/useCalendar'
import { useMyPermissions } from '../../hooks/usePermissions'
import { Icon } from '../../components/icons'
import { PageHeader } from '../../components/ui'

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
    const isSunday = d.getDay() === 0
    setSelected(key)
    setMode(isSunday ? 'holiday' : (row ? (row.is_workday ? 'working' : 'holiday') : 'working'))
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
    `flex-1 rounded-lg px-3 py-2 text-sm font-medium transition ${
      active
        ? tone === 'working'
          ? 'bg-emerald-600 text-white shadow-sm'
          : 'bg-rose-600 text-white shadow-sm'
        : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
    }`

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        icon="calendar"
        eyebrow="Planning"
        title="Working calendar"
        description="Sundays are always off. Mark special days as holidays; every other day is a working day by default."
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <section className="card animate-rise overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-stone-100 px-3.5 py-2.5">
            <button
              type="button"
              onClick={() => setAnchor(new Date(year, month - 1, 1))}
              className="btn btn-ghost btn-icon btn-sm"
              aria-label="Previous month"
            >
              <Icon name="chevronLeft" size={15} />
            </button>
            <span className="min-w-[9.5rem] text-center text-sm font-semibold text-stone-900">{monthLabel}</span>
            <button
              type="button"
              onClick={() => setAnchor(new Date(year, month + 1, 1))}
              className="btn btn-ghost btn-icon btn-sm"
              aria-label="Next month"
            >
              <Icon name="chevronRight" size={15} />
            </button>
            <button
              type="button"
              onClick={() => setAnchor(new Date())}
              className="btn btn-ghost btn-sm ml-auto"
            >
              Today
            </button>
          </div>

          <div className="p-3 sm:p-4">
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase tracking-wide text-stone-400">
              {WEEKDAYS.map((w) => (
                <div key={w} className="py-1.5">{w}</div>
              ))}
            </div>
            <div className="mt-0.5 grid grid-cols-7 gap-1">
              {Array.from({ length: leading }).map((_, i) => (
                <div key={`lead-${i}`} />
              ))}
              {days.map((d) => {
                const key = keyOf(d)
                const row = byDate.get(key)
                const isSunday = d.getDay() === 0
                const workday = row ? row.is_workday : !isSunday
                const offLabel = isSunday ? (
                  <span className="mt-0.5 text-[10px] text-stone-400">off</span>
                ) : null
                const isSelected = selected === key
                const isToday = key === todayKey
                const ring = isSelected
                  ? 'ring-2 ring-brand-500'
                  : isToday
                    ? 'ring-1 ring-stone-900/60'
                    : row
                      ? row.is_workday
                        ? 'ring-1 ring-brand-300'
                        : 'ring-1 ring-rose-200'
                      : ''
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => selectDay(d)}
                    aria-pressed={isSelected}
                    className={`relative flex h-16 flex-col items-center justify-center rounded-xl border text-sm transition ${ring} ${
                      workday
                        ? 'border-stone-200 bg-white text-stone-900 hover:border-brand-400 hover:shadow-sm'
                        : 'border-transparent bg-stone-100/80 text-stone-500 hover:bg-stone-100'
                    } ${row ? (row.is_workday ? 'border-brand-200 bg-brand-50/50' : 'border-rose-200 bg-rose-50/70') : ''} ${
                      isSelected ? 'border-brand-500 bg-white shadow-sm' : ''
                    } ${isToday ? 'font-bold' : ''}`}
                  >
                    <span className="tabular-nums">{d.getDate()}</span>
                    {row ? (
                      <span className={`mt-0.5 text-[10px] font-medium ${row.is_workday ? 'text-brand-700' : 'text-rose-600'}`}>
                        {row.is_workday ? 'working' : 'holiday'}
                      </span>
                    ) : offLabel}
                    {isToday && (
                      <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-brand-500" aria-hidden="true" />
                    )}
                  </button>
                )
              })}
            </div>

            <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-stone-100 pt-3 text-[11px] text-stone-500">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-stone-300 bg-white" /> working day</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-stone-200" /> Sunday / holiday</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-rose-50 ring-1 ring-rose-300" /> holiday override</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-brand-50 ring-1 ring-brand-400" /> working override</span>
            </div>
          </div>
        </section>

        <div className="space-y-4">
          <section className="card animate-rise delay-1 p-4">
            <p className="eyebrow">Selected day</p>
            {selected ? (
              <div key={selected} className="animate-pop">
                <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-stone-900">
                  <Icon name="calendar" size={14} className="text-stone-400" />
                  {labelOf(selected)}
                </p>

                <div className="mt-4 flex gap-2" role="radiogroup" aria-label="Day type">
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

                <label htmlFor="day-note" className="label mt-4">
                  Note (optional)
                </label>
                <input
                  id="day-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Diwali, maintenance shutdown"
                  className="field mt-1"
                />

                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={save}
                    disabled={setWorkday.isPending || !canManage}
                    className="btn btn-primary"
                  >
                    {setWorkday.isPending ? 'Saving…' : 'Save day'}
                  </button>
                  {byDate.has(selected) && (
                    <button
                      type="button"
                      onClick={clearSelected}
                      disabled={clear.isPending || !canManage}
                      className="btn btn-ghost"
                    >
                      Clear override
                    </button>
                  )}
                </div>
                {!canManage && (
                  <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
                    You can view the calendar but not change it (calendar.manage right is required).
                  </p>
                )}
                <p className="mt-3 text-xs text-stone-500">
                  Sundays are always off. Only marked special days are holidays; every other day works.
                </p>
              </div>
            ) : (
              <p className="mt-2 text-sm leading-relaxed text-stone-500">Pick a day on the calendar to set it as working or holiday.</p>
            )}
          </section>

          <section className="card animate-rise delay-2 overflow-hidden">
            <div className="flex items-center justify-between border-b border-stone-100 px-4 py-2.5">
              <span className="text-sm font-semibold text-stone-900">Overrides this month</span>
              <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-stone-600">{overrides.length}</span>
            </div>
            <ul className="scroll-thin max-h-64 divide-y divide-stone-100 overflow-y-auto">
              {overrides.length === 0 && (
                <li className="px-4 py-5 text-sm text-stone-500">
                  No overrides yet. Sundays are off automatically.
                </li>
              )}
              {overrides.map((r) => (
                <li key={r.date} className="flex items-center gap-2 px-4 py-2.5 transition hover:bg-stone-50/70">
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      r.is_workday ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'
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
                    className="ml-auto shrink-0 text-xs font-medium text-rose-600 hover:underline"
                  >
                    remove
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  )
}
