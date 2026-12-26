import { useMemo, useState } from 'react'
import type { EngineArticle } from '../production/engineClient'
import { monthWeekGroups, type MonthWeekBasis, type PoBucket, type TrimTone } from '../production/monthWeek'
import { Icon } from './icons'

export type WeekFilter = { basis: MonthWeekBasis; start: string | null }

const BASIS: { id: MonthWeekBasis; label: string; hint: string }[] = [
  { id: 'pp', label: 'PP date', hint: 'Meeting column A' },
  { id: 'ex', label: 'Ex-factory date', hint: 'Meeting column F' },
]

const PP_TONE: Record<string, string> = {
  '0-7': 'bg-emerald-50 text-emerald-700',
  '8-14': 'bg-sky-50 text-sky-700',
  '15-30': 'bg-amber-50 text-amber-800',
  '31+': 'bg-rose-50 text-rose-700',
  missing_pp: 'bg-stone-100 text-stone-600',
}

const TRIM_TONE: Record<TrimTone, { dot: string; chip: string; label: string }> = {
  covered: { dot: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-800', label: 'Covered' },
  partial: { dot: 'bg-amber-500', chip: 'bg-amber-50 text-amber-800', label: 'Partial' },
  missing: { dot: 'bg-rose-500', chip: 'bg-rose-50 text-rose-700', label: 'Missing' },
  unknown: { dot: 'bg-stone-400', chip: 'bg-stone-100 text-stone-600', label: 'No BOM' },
}

function pct(part: number, whole: number): number {
  return whole > 0 ? Math.max(0, Math.min(100, Math.round((part * 100) / whole))) : 0
}

function Kpi({ label, value, note, tone }: { label: string; value: number; note?: string; tone: string }) {
  return <div className="rounded-xl border border-stone-200 bg-white p-3 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md motion-reduce:transform-none motion-reduce:transition-none">
    <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-stone-500">
      <span className={`h-1.5 w-1.5 rounded-full ${tone}`} aria-hidden="true" />
      {label}
    </p>
    <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight text-stone-900">{value.toLocaleString()}</p>
    {note && <p className="mt-0.5 text-[11px] tabular-nums text-stone-500">{note}</p>}
  </div>
}

function AgeingCells({ row }: { row: PoBucket }) {
  const pp = row.ppAgeDays == null
    ? <span className="inline-flex rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600">No PP</span>
    : <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${PP_TONE[row.ppBucket] ?? PP_TONE.missing_pp}`}>{row.ppAgeDays}d</span>
  const ex = row.exOverdueDays != null
    ? <span className="inline-flex rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium tabular-nums text-rose-700">+{row.exOverdueDays}d late</span>
    : row.exDays == null
      ? <span className="inline-flex rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600">No EX</span>
      : row.exDays > 0
        ? <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">Shipped</span>
        : <span className="inline-flex rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium tabular-nums text-sky-700">In {-row.exDays}d</span>
  return <>
    <td className="whitespace-nowrap px-2 py-1.5">{pp}</td>
    <td className="whitespace-nowrap px-2 py-1.5">{ex}</td>
  </>
}

function PoTable({ pos, activePo, onPickPo }: {
  pos: PoBucket[]
  activePo?: string | null
  onPickPo?: (key: string) => void
}) {
  const [showAll, setShowAll] = useState(false)
  const limit = 12
  const shown = showAll ? pos : pos.slice(0, limit)
  return <div>
    <div className="mb-1.5 flex items-center justify-between gap-2">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">POs in this month <span className="ml-1 rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold text-stone-600">{pos.length.toLocaleString()}</span></p>
      {onPickPo && <p className="text-[10px] text-stone-400">Click a PO to filter the list below.</p>}
    </div>
    <div className="overflow-x-auto rounded-lg border border-stone-200">
      <table className="w-full min-w-[620px] text-left text-xs">
        <thead>
          <tr className="bg-stone-50 text-[10px] uppercase tracking-wide text-stone-500">
            <th className="px-2 py-1.5 font-medium">PO / Buyer</th>
            <th className="px-2 py-1.5 text-right font-medium">Art</th>
            <th className="px-2 py-1.5 text-right font-medium">Ordered</th>
            <th className="px-2 py-1.5 text-right font-medium">Packed</th>
            <th className="px-2 py-1.5 text-right font-medium">Shipped</th>
            <th className="px-2 py-1.5 font-medium">PP age</th>
            <th className="px-2 py-1.5 font-medium">Ex-factory</th>
            <th className="px-2 py-1.5 font-medium">Trims</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100 tabular-nums">
          {shown.map((row) => {
            const active = activePo === row.key
            const trim = TRIM_TONE[row.trims]
            return <tr key={row.key} className={`transition-colors duration-150 motion-reduce:transition-none ${active ? 'bg-brand-50' : 'hover:bg-stone-50'}`}>
              <td className="px-2 py-1.5">
                <button
                  type="button"
                  disabled={!onPickPo}
                  aria-pressed={onPickPo ? active : undefined}
                  onClick={() => onPickPo?.(row.key)}
                  className={`block text-left ${onPickPo ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  <span className={`flex items-center gap-1 font-semibold ${active ? 'text-brand-800' : 'text-stone-900'} ${onPickPo ? 'underline-offset-4 hover:underline' : ''}`}>
                    {row.po}
                    {active && <Icon name="check" size={12} className="text-brand-700" />}
                  </span>
                  <span className="block text-[10px] font-normal text-stone-500">{row.buyer}</span>
                </button>
              </td>
              <td className="px-2 py-1.5 text-right text-stone-700">{row.articles.toLocaleString()}</td>
              <td className="px-2 py-1.5 text-right text-stone-700">{row.ordered.toLocaleString()}</td>
              <td className="px-2 py-1.5 text-right text-stone-700">{row.packed.toLocaleString()}</td>
              <td className="px-2 py-1.5 text-right text-stone-700">{row.shipped.toLocaleString()}</td>
              <AgeingCells row={row} />
              <td className="whitespace-nowrap px-2 py-1.5">
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${trim.chip}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${trim.dot}`} aria-hidden="true" />
                  {trim.label}
                </span>
              </td>
            </tr>
          })}
        </tbody>
      </table>
    </div>
    {pos.length > limit && <button
      type="button"
      aria-expanded={showAll}
      onClick={() => setShowAll((v) => !v)}
      className="mt-1.5 min-h-9 text-xs font-medium text-brand-800 underline underline-offset-4 hover:text-stone-900"
    >{showAll ? 'Show fewer POs' : `Show all ${pos.length.toLocaleString()} POs`}</button>}
  </div>
}

export function MonthWeekBoard({ articles, basis, onBasisChange, activeWeek, onPickWeek, activePo, onPickPo }: {
  articles: EngineArticle[]
  basis: MonthWeekBasis
  onBasisChange: (basis: MonthWeekBasis) => void
  activeWeek?: WeekFilter | null
  onPickWeek?: (week: WeekFilter) => void
  activePo?: string | null
  onPickPo?: (key: string) => void
}) {
  const groups = useMemo(() => monthWeekGroups(articles, basis), [articles, basis])
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const totals = useMemo(() => groups.reduce(
    (acc, m) => ({ articles: acc.articles + m.articles, ordered: acc.ordered + m.ordered, packed: acc.packed + m.packed, shipped: acc.shipped + m.shipped }),
    { articles: 0, ordered: 0, packed: 0, shipped: 0 },
  ), [groups])

  function toggle(key: string) {
    setClosed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  return <section aria-label="Month and week view" className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h3 className="text-sm font-semibold tracking-tight text-stone-900">Month, week and PO</h3>
        <p className="mt-0.5 text-xs text-stone-500">Running articles only. Weeks run Monday to Sunday. A week sits in the month of its Monday. Trims colour: green covered, amber partial, red missing, grey no BOM.</p>
      </div>
      <div role="group" aria-label="Date basis" className="relative inline-flex rounded-xl bg-stone-100 p-1 text-xs shadow-inner">
        <span
          aria-hidden="true"
          className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-lg bg-white shadow-sm ring-1 ring-stone-200 transition-transform duration-300 ease-out motion-reduce:transition-none ${basis === 'ex' ? 'translate-x-full' : ''}`}
        />
        {BASIS.map((b) => <button
          key={b.id}
          type="button"
          aria-pressed={basis === b.id}
          title={b.hint}
          onClick={() => onBasisChange(b.id)}
          className={`relative z-10 min-h-9 min-w-30 flex-1 rounded-lg px-3 font-medium transition-colors duration-200 motion-reduce:transition-none ${basis === b.id ? 'text-stone-900' : 'text-stone-500 hover:text-stone-800'}`}
        >{b.label}</button>)}
      </div>
    </div>

    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <Kpi label="Running articles" value={totals.articles} tone="bg-stone-500" />
      <Kpi label="Ordered" value={totals.ordered} tone="bg-sky-500" />
      <Kpi label="Packed" value={totals.packed} note={`${pct(totals.packed, totals.ordered)}% of ordered`} tone="bg-brand-500" />
      <Kpi label="Shipped" value={totals.shipped} note={`${pct(totals.shipped, totals.ordered)}% of ordered`} tone="bg-emerald-500" />
    </div>

    {!groups.length && <p className="rounded-xl border border-dashed border-stone-200 bg-stone-50 px-4 py-6 text-center text-sm text-stone-600">No running articles to group.</p>}

    <div className="space-y-3">
      {groups.map((month, index) => {
        const key = month.key ?? 'none'
        const open = !closed.has(key)
        return <div
          key={key}
          style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}
          className={`animate-rise overflow-hidden rounded-xl border bg-white shadow-sm transition-[border-color,box-shadow] duration-200 motion-reduce:animate-none ${month.current ? 'border-brand-300 shadow-[0_10px_28px_-22px_rgba(154,96,20,0.8)]' : 'border-stone-200'}`}
        >
          <button
            type="button"
            aria-expanded={open}
            aria-controls={`month-${key}`}
            onClick={() => toggle(key)}
            className="flex w-full items-center gap-3 bg-gradient-to-r from-stone-50 via-white to-white px-3 py-2.5 text-left transition-colors hover:from-brand-50/60 motion-reduce:transition-none"
          >
            <Icon name="chevronDown" size={15} className={`shrink-0 text-stone-500 transition-transform duration-300 motion-reduce:transition-none ${open ? '' : '-rotate-90'}`} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold tracking-tight text-stone-900">{month.label}</span>
                {month.current && <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-800">This month</span>}
              </span>
              <span className="mt-0.5 block text-[11px] tabular-nums text-stone-500">
                {month.articles.toLocaleString()} articles · {month.pos.length.toLocaleString()} POs · {month.ordered.toLocaleString()} ordered
              </span>
            </span>
            <span className="hidden shrink-0 items-center gap-3 text-right text-[11px] tabular-nums text-stone-500 sm:flex">
              <span><span className="block font-semibold text-brand-700">{month.packed.toLocaleString()}</span>packed</span>
              <span><span className="block font-semibold text-emerald-700">{month.shipped.toLocaleString()}</span>shipped</span>
            </span>
          </button>

          <div className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
            <div className="overflow-hidden">
              <div id={`month-${key}`} className="space-y-3 border-t border-stone-100 px-3 pb-3 pt-2.5">
                <div className="space-y-2">
                  <div className="flex h-2 overflow-hidden rounded-full bg-stone-100" aria-hidden="true">
                    <span className="h-full rounded-r-full bg-emerald-500 transition-[width] duration-700 ease-out motion-reduce:transition-none" style={{ width: `${pct(month.shipped, month.ordered)}%` }} />
                    <span className="h-full bg-brand-400 transition-[width] duration-700 ease-out motion-reduce:transition-none" style={{ width: `${Math.max(0, pct(month.packed, month.ordered) - pct(month.shipped, month.ordered))}%` }} />
                  </div>
                  <div className="flex flex-wrap gap-x-3 text-[10px] tabular-nums text-stone-500">
                    <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Shipped {pct(month.shipped, month.ordered)}%</span>
                    <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-brand-400" />Packed {pct(month.packed, month.ordered)}%</span>
                  </div>
                </div>

                <ul className="grid gap-1 sm:grid-cols-2">
                  {month.weeks.map((week) => {
                    const active = !!activeWeek && activeWeek.basis === basis && activeWeek.start === week.key
                    const packedPct = pct(week.packed, week.ordered)
                    const shippedPct = pct(week.shipped, week.ordered)
                    const body = <>
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <span className="flex items-center gap-1.5 text-xs font-medium text-stone-900">
                          {week.label}
                          {week.current && <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">This week</span>}
                          {active && <Icon name="check" size={13} className="text-brand-700" />}
                        </span>
                        <span className="text-[11px] tabular-nums text-stone-500">{week.articles.toLocaleString()} art · {week.ordered.toLocaleString()} pcs</span>
                      </div>
                      <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-stone-100" aria-hidden="true">
                        <span className="h-full bg-emerald-500 transition-[width] duration-700 ease-out motion-reduce:transition-none" style={{ width: `${shippedPct}%` }} />
                        <span className="h-full bg-brand-400 transition-[width] duration-700 ease-out motion-reduce:transition-none" style={{ width: `${Math.max(0, packedPct - shippedPct)}%` }} />
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 text-[10px] tabular-nums text-stone-500">
                        <span className="text-brand-800">Packed {week.packed.toLocaleString()} · {packedPct}%</span>
                        <span className="text-emerald-700">Shipped {week.shipped.toLocaleString()} · {shippedPct}%</span>
                      </div>
                    </>
                    return <li key={week.key ?? 'none'}>
                      {onPickWeek ? <button
                        type="button"
                        aria-pressed={active}
                        aria-label={`Filter articles for week ${week.label}`}
                        onClick={() => onPickWeek({ basis, start: week.key })}
                        className={`w-full rounded-lg px-2 py-2 text-left transition duration-200 motion-reduce:transition-none ${active ? 'bg-brand-50 ring-1 ring-brand-400' : 'hover:bg-stone-50'}`}
                      >{body}</button> : <div className="rounded-lg px-2 py-2">{body}</div>}
                    </li>
                  })}
                </ul>

                <PoTable pos={month.pos} activePo={activePo} onPickPo={onPickPo} />
              </div>
            </div>
          </div>
        </div>
      })}
    </div>
  </section>
}
