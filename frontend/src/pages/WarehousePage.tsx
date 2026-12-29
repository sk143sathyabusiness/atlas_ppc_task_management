import { useMemo, useState } from 'react'
import { LiveBanner } from '../components/LiveBanner'
import { useLiveUpdate } from '../hooks/useLiveUpdate'
import { Link } from 'react-router-dom'
import type { EngineArticle } from '../production/engineClient'
import { discrepancySummary } from '../production/warehouse'

type Kind = 'all' | 'missing' | 'zero' | 'shortfall' | 'ok'

export function WarehousePage() {
  const live = useLiveUpdate()
  const articles = (live.data?.articles ?? []) as EngineArticle[]
  const error = live.error
  const loading = live.loading && !live.data
  const [kind, setKind] = useState<Kind>('all')
  const [q, setQ] = useState('')

  const summary = useMemo(() => discrepancySummary(articles), [articles])
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return articles.filter((a) => {
      const k = a.discrepancy?.kind ?? 'ok'
      if (kind !== 'all' && k !== kind) return false
      if (!needle) return true
      const hay = [a.buyer, a.po, a.article, a.size, a.colour, a.design_no, a.design].map((v) => String(v ?? '').toLowerCase()).join(' ')
      return hay.includes(needle)
    })
  }, [articles, kind, q])

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="mb-4"><LiveBanner state={live.state} staleUpstream={live.staleUpstream} retryCount={live.retryCount} paused={live.paused} onRefresh={() => void live.manualRefresh()} intervalMs={live.intervalMs} onIntervalChange={live.setIntervalMs} /></div>
      <div className="flex flex-col items-start gap-4 border-b border-neutral-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">Warehouse</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-neutral-950 sm:text-3xl">Warehouse reconciliation</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-600">Compare warehouse quantity against packed quantity from the meeting file. Read-only.</p>
        </div>
        <span className="flex shrink-0 flex-col items-start gap-1 text-sm font-medium text-neutral-700 sm:items-end"><Link to="/po-tracker?focus=wh" className="underline underline-offset-4">Open PO tracker (WH + fabric)</Link><Link to="/import-plan" className="underline underline-offset-4">Import plan</Link></span>
      </div>

      {error ? <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div> : null}

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {([
          ['missing', 'Missing WH', summary.missing],
          ['zero', 'Zero WH', summary.zero],
          ['shortfall', 'Shortfall', summary.shortfall],
          ['ok', 'OK', summary.ok],
          ['all', 'Total', articles.length],
        ] as const).map(([k, label, value]) => (
          <button key={k} type="button" onClick={() => setKind(k)}
            className={`rounded-xl border px-4 py-3 text-left ${kind === k ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 bg-white text-neutral-900'}`}>
            <div className={`text-[11px] font-semibold uppercase tracking-[0.14em] ${kind === k ? 'text-neutral-300' : 'text-neutral-500'}`}>{label}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
          </button>
        ))}
      </div>

      <div className="mt-5 flex items-center gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search buyer, PO, article, size, colour"
          className="w-full max-w-md rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-neutral-500" />
        <div className="text-sm text-neutral-500">{loading ? 'Loading...' : `${rows.length} rows`}</div>
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-neutral-200 bg-white">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-neutral-50 text-[11px] uppercase tracking-[0.12em] text-neutral-500">
            <tr>
              {['Buyer', 'PO', 'Article', 'Size', 'Colour', 'WH qty', 'Packed', 'Ordered', 'Issued', 'Discrepancy', 'Shortfall'].map((h) => (
                <th key={h} className="px-3 py-3 font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {rows.map((a) => {
              const d = a.discrepancy?.kind ?? 'ok'
              return (
                <tr key={a.id} className="text-neutral-800">
                  <td className="px-3 py-2">{String(a.buyer ?? '')}</td>
                  <td className="px-3 py-2 font-medium">{String(a.po ?? '')}</td>
                  <td className="px-3 py-2">{String(a.article ?? '')}</td>
                  <td className="px-3 py-2">{String(a.size ?? '')}</td>
                  <td className="px-3 py-2">{String(a.colour ?? '')}</td>
                  <td className="px-3 py-2 tabular-nums">{a.wh_qty ?? ''}</td>
                  <td className="px-3 py-2 tabular-nums">{a.packed ?? ''}</td>
                  <td className="px-3 py-2 tabular-nums">{a.ordered ?? ''}</td>
                  <td className="px-3 py-2 tabular-nums">{a.issued ?? ''}</td>
                  <td className="px-3 py-2">
                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] ${
                      d === 'missing' ? 'bg-red-100 text-red-800' : d === 'zero' ? 'bg-amber-100 text-amber-800' : d === 'shortfall' ? 'bg-orange-100 text-orange-800' : 'bg-emerald-100 text-emerald-800'
                    }`}>{d}</span>
                  </td>
                  <td className="px-3 py-2 tabular-nums">{a.discrepancy?.shortfall_qty ?? ''}</td>
                </tr>
              )
            })}
            {!loading && rows.length === 0 ? (
              <tr><td colSpan={11} className="px-3 py-8 text-center text-sm text-neutral-500">No rows.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  )
}
