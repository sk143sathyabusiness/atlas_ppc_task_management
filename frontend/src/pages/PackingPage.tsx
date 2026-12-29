import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { PageHeader } from '../components/ui'
import { LiveBanner } from '../components/LiveBanner'
import { useLiveUpdate } from '../hooks/useLiveUpdate'
import type { EngineArticle } from '../production/engineClient'
import { packingReadiness, packingSummary, type PackingReadiness } from '../production/packing'
import { notifyEvent, packingShortEventKey } from '../production/notify'

const LABEL: Record<PackingReadiness, string> = { not_started:'Not started', in_progress:'In progress', ready_to_pack:'Ready to pack', packed:'Packed', short:'Short' }
const CHIP: Record<PackingReadiness, string> = {
  not_started:'bg-stone-100 text-stone-600', in_progress:'bg-amber-50 text-amber-700', ready_to_pack:'bg-sky-50 text-sky-700', packed:'bg-emerald-50 text-emerald-700', short:'bg-rose-50 text-rose-700'
}

export function PackingPage() {
  const live = useLiveUpdate()
  const rows = (live.data?.articles ?? []) as EngineArticle[]
  const error = live.error
  const [filter, setFilter] = useState<PackingReadiness | 'all'>('all')
  const [q, setQ] = useState('')

  const summary = useMemo(() => packingSummary(rows), [rows])
  useEffect(() => {
    for (const a of rows) {
      const r = packingReadiness(a)
      if (r === 'short') {
        void notifyEvent('packing_short', packingShortEventKey(a.id), {
          article_id: a.id,
          buyer: a.buyer,
          po: a.po,
          article: a.article,
          readiness: r,
          ordered: a.ordered,
          packed: a.packed,
          goods_ready: a.goods_ready,
          shipped: a.shipped,
        })
      }
    }
  }, [rows])
  const visible = useMemo(() => rows.filter((a) => {
    if (filter !== 'all' && packingReadiness(a) !== filter) return false
    if (!q.trim()) return true
    const hay = [a.buyer,a.po,a.article,a.design,a.colour].map((v) => String(v ?? '').toLowerCase()).join(' ')
    return hay.includes(q.trim().toLowerCase())
  }), [rows, filter, q])

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="mb-4"><LiveBanner state={live.state} staleUpstream={live.staleUpstream} retryCount={live.retryCount} paused={live.paused} onRefresh={() => void live.manualRefresh()} intervalMs={live.intervalMs} onIntervalChange={live.setIntervalMs} /></div>
      <PageHeader title="Packing readiness" description="Physical packing readiness (packed/goods-ready vs ordered). WH planning comparison stays separate." actions={<span className="flex items-center gap-4"><Link to="/po-tracker?focus=packing" className="text-sm text-sky-700 hover:underline">Open PO tracker (packing)</Link><Link to="/warehouse" className="text-sm text-sky-700 hover:underline">WH planning comparison</Link></span>} />
      {error && <div className="mb-4 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {(Object.keys(LABEL) as PackingReadiness[]).map((k) => (
          <button key={k} onClick={() => setFilter(k)} className={`card p-3 text-left ${filter===k?'ring-2 ring-stone-900':''}`}>
            <div className="text-xs text-stone-500">{LABEL[k]}</div>
            <div className="mt-1 text-xl font-semibold text-stone-900">{summary[k]}</div>
          </button>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search buyer / PO / article" className="input max-w-xs" />
        <button onClick={() => setFilter('all')} className="text-sm text-stone-500 hover:text-stone-900">All ({rows.length})</button>
      </div>
      <div className="overflow-auto rounded-2xl border border-stone-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-stone-50 text-left text-xs text-stone-500">
            <tr>{['Buyer','PO','Article','Ordered','Packed','Goods ready','Shipped','Readiness'].map((h)=><th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {visible.map((a) => { const r = packingReadiness(a); return (
              <tr key={a.id} className="border-t border-stone-100">
                <td className="px-3 py-2">{a.buyer ?? '-'}</td>
                <td className="px-3 py-2">{a.po ?? '-'}</td>
                <td className="px-3 py-2">{a.article ?? '-'}</td>
                <td className="px-3 py-2">{a.ordered ?? '-'}</td>
                <td className="px-3 py-2">{a.packed ?? '-'}</td>
                <td className="px-3 py-2">{a.goods_ready ?? '-'}</td>
                <td className="px-3 py-2">{a.shipped ?? '-'}</td>
                <td className="px-3 py-2"><span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${CHIP[r]}`}>{LABEL[r]}</span></td>
              </tr>
            )})}
            {visible.length === 0 && <tr><td colSpan={8} className="px-3 py-8 text-center text-stone-400">No articles.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
