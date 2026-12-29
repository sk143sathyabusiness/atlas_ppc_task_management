import { useEffect, useMemo, useState } from 'react'
import { LiveBanner } from '../components/LiveBanner'
import { useLiveUpdate } from '../hooks/useLiveUpdate'
import { Link } from 'react-router-dom'
import { addReceipt, confirmReceipt, listReceipts, type EngineArticle, type Receipt } from '../production/engineClient'
import { coverageSummary } from '../production/coverage'

type Filter = 'all' | 'missing' | 'partial' | 'covered' | 'over' | 'unknown'

function statusTone(s: string | null | undefined) {
  if (s === 'covered') return 'bg-emerald-100 text-emerald-800'
  if (s === 'over') return 'bg-sky-100 text-sky-800'
  if (s === 'partial') return 'bg-amber-100 text-amber-800'
  if (s === 'missing') return 'bg-red-100 text-red-800'
  return 'bg-neutral-100 text-neutral-700'
}

export function TrimsPage() {
  const [receipts, setReceipts] = useState<Receipt[]>([])
  const [receiptError, setReceiptError] = useState('')
  const [loadingReceipts, setLoadingReceipts] = useState(true)
  const [filter, setFilter] = useState<Filter>('all')
  const [q, setQ] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const live = useLiveUpdate({ onData: () => setReloadKey((k) => k + 1) })
  const articles = (live.data?.articles ?? []) as EngineArticle[]
  const error = receiptError || live.error
  const loading = (live.loading && !live.data) || loadingReceipts
  const [selected, setSelected] = useState<EngineArticle | null>(null)
  const [trimGroup, setTrimGroup] = useState('')
  const [qty, setQty] = useState('')
  const [reference, setReference] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')

  async function loadReceipts() {
    setLoadingReceipts(true)
    try {
      const r = await listReceipts()
      setReceipts(r)
      setReceiptError('')
    } catch (e: unknown) {
      setReceiptError(e instanceof Error ? e.message : 'Failed to load receipts')
    } finally {
      setLoadingReceipts(false)
    }
  }

  async function reload() {
    await Promise.all([live.refresh(), loadReceipts()])
  }

  useEffect(() => { void loadReceipts() }, [reloadKey])

  const summary = useMemo(() => coverageSummary(articles), [articles])
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return articles.filter((a) => {
      const s = a.coverage?.status ?? 'unknown'
      if (filter !== 'all' && s !== filter) return false
      if (!needle) return true
      const hay = [a.buyer, a.po, a.article, a.size, a.colour, a.design_no, a.design].map((v) => String(v ?? '').toLowerCase()).join(' ')
      return hay.includes(needle)
    })
  }, [articles, filter, q])

  const selectedGroups = selected?.coverage?.groups ?? []

  async function submitReceipt(confirm: boolean) {
    if (!selected) return
    if (!trimGroup.trim()) { setMessage('Select a trim group.'); return }
    const n = Number(qty)
    if (!Number.isFinite(n) || n < 0) { setMessage('Enter a valid quantity.'); return }
    setSaving(true)
    setMessage('')
    try {
      await addReceipt({ article_id: selected.id, trim_group: trimGroup, qty: n, reference: reference.trim(), confirm })
      await reload()
      setQty('')
      setReference('')
      setMessage(confirm ? 'Receipt saved and confirmed.' : 'Receipt saved.')
    } catch (e: unknown) {
      setMessage(e instanceof Error ? e.message : 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  async function doConfirm(rec: Receipt) {
    setSaving(true)
    setMessage('')
    try {
      await confirmReceipt({ article_id: rec.article_id, trim_group: rec.trim_group, reference: rec.reference })
      await reload()
      setMessage('Receipt confirmed.')
    } catch (e: unknown) {
      setMessage(e instanceof Error ? e.message : 'Confirm failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="mb-4"><LiveBanner state={live.state} staleUpstream={live.staleUpstream} retryCount={live.retryCount} paused={live.paused} onRefresh={() => void live.manualRefresh()} intervalMs={live.intervalMs} onIntervalChange={live.setIntervalMs} /></div>
      <div className="flex flex-col items-start gap-4 border-b border-neutral-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-500">Trims</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-neutral-950 sm:text-3xl">Stores confirmation</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-neutral-600">Enter trim receipts against BOM-required groups. Coverage is computed from ordered quantity per required group. Articles with no BOM match show no coverage.</p>
        </div>
        <span className="flex shrink-0 flex-col items-start gap-1 text-sm font-medium text-neutral-700 sm:items-end"><Link to="/po-tracker?focus=cutting" className="underline underline-offset-4">Open PO tracker (trims vs cutting)</Link><Link to="/import-plan" className="underline underline-offset-4">Import plan</Link></span>
      </div>

      {error ? <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div> : null}
      {message ? <div className="mt-4 rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm text-neutral-800">{message}</div> : null}

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-6">
        {([
          ['all', 'Total', articles.length],
          ['missing', 'Missing', summary.missing],
          ['partial', 'Partial', summary.partial],
          ['covered', 'Covered', summary.covered],
          ['over', 'Over', summary.over],
          ['unknown', 'No BOM', summary.unknown],
        ] as const).map(([k, label, value]) => (
          <button key={k} type="button" onClick={() => setFilter(k)}
            className={`rounded-xl border px-4 py-3 text-left ${filter === k ? 'border-neutral-900 bg-neutral-900 text-white' : 'border-neutral-200 bg-white text-neutral-900'}`}>
            <div className={`text-[11px] font-semibold uppercase tracking-[0.14em] ${filter === k ? 'text-neutral-300' : 'text-neutral-500'}`}>{label}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
          </button>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search buyer, PO, article, size, colour"
              aria-label="Search trims articles"
              className="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 outline-none focus:border-neutral-500 sm:max-w-md" />
            <div className="shrink-0 text-sm text-neutral-500">{loading ? 'Loading...' : `${rows.length} rows`}</div>
          </div>
          <div className="mt-4 overflow-x-auto rounded-xl border border-neutral-200 bg-white">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-neutral-50 text-[11px] uppercase tracking-[0.12em] text-neutral-500">
                <tr>
                  {['Buyer', 'PO', 'Article', 'Coverage', 'Groups', 'Action'].map((h) => <th key={h} className="px-3 py-3 font-semibold">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {rows.slice(0, 200).map((a) => {
                  const s = a.coverage?.status ?? null
                  return (
                    <tr key={a.id} className="text-neutral-800">
                      <td className="px-3 py-2">{String(a.buyer ?? '')}</td>
                      <td className="px-3 py-2 font-medium">{String(a.po ?? '')}</td>
                      <td className="px-3 py-2">{String(a.article ?? '')}</td>
                      <td className="px-3 py-2"><span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] ${statusTone(s)}`}>{s ?? 'no bom'}</span></td>
                      <td className="px-3 py-2 tabular-nums">{a.coverage?.group_count ?? ''}</td>
                      <td className="px-3 py-2">
                        <button type="button" onClick={() => { setSelected(a); setTrimGroup(a.coverage?.groups?.[0]?.trim_group ?? ''); setMessage('') }}
                          className="text-sm font-medium text-neutral-900 underline underline-offset-4">
                          {selected?.id === a.id ? 'Selected' : 'Select'}
                        </button>
                      </td>
                    </tr>
                  )
                })}
                {!loading && rows.length === 0 ? <tr><td colSpan={6} className="px-3 py-8 text-center text-sm text-neutral-500">No rows.</td></tr> : null}
              </tbody>
            </table>
            {rows.length > 200 ? <div className="border-t border-neutral-100 px-3 py-2 text-xs text-neutral-500">Showing first 200 rows. Use search/filter to narrow.</div> : null}
          </div>
        </div>

        <div className="min-w-0 rounded-xl border border-neutral-200 bg-white p-4">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">Receipt entry</div>
          {!selected ? (
            <p className="mt-3 text-sm text-neutral-600">Select an article to enter a trim receipt.</p>
          ) : (
            <>
              <div className="mt-3 rounded-lg bg-neutral-50 px-3 py-3 text-sm text-neutral-800">
                <div className="font-medium">{String(selected.buyer ?? '')} / PO {String(selected.po ?? '')}</div>
                <div className="mt-1 text-neutral-600">{String(selected.article ?? '')} {selected.size ? `- ${selected.size}` : ''} {selected.colour ? `- ${selected.colour}` : ''}</div>
                <div className="mt-1 text-xs text-neutral-500">BOM match: {selected.bom_match} - Ordered: {selected.ordered ?? 'n/a'}</div>
              </div>

              {selected.coverage == null ? (
                <p className="mt-4 text-sm text-amber-800">Cannot compute coverage because BOM match is missing.</p>
              ) : (
                <>
                  <label className="mt-4 block text-sm font-medium text-neutral-800">Trim group
                    <select value={trimGroup} onChange={(e) => setTrimGroup(e.target.value)} className="mt-1 w-full max-w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm">
                      <option value="">Select group</option>
                      {selectedGroups.map((g) => <option key={g.trim_group} value={g.trim_group}>{g.trim_group} ({g.status}, req {g.required}, rec {g.received})</option>)}
                    </select>
                  </label>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <label className="block text-sm font-medium text-neutral-800">Qty received
                      <input value={qty} onChange={(e) => setQty(e.target.value)} inputMode="decimal" className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
                    </label>
                    <label className="block text-sm font-medium text-neutral-800">Reference
                      <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="GRN / PO ref" className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm" />
                    </label>
                  </div>
                  <div className="mt-4 flex gap-2">
                    <button type="button" disabled={saving} onClick={() => void submitReceipt(false)} className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">Save receipt</button>
                    <button type="button" disabled={saving} onClick={() => void submitReceipt(true)} className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-900 disabled:opacity-50">Save + confirm</button>
                  </div>

                  <div className="mt-6">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">Group coverage</div>
                    <div className="mt-2 max-h-72 overflow-auto rounded-lg border border-neutral-200">
                      <table className="min-w-full text-left text-xs">
                        <thead className="bg-neutral-50 text-neutral-500"><tr>{['Group','Req','Recvd','Status','Ref','Conf'].map(h=><th key={h} className="px-2 py-2 font-semibold">{h}</th>)}</tr></thead>
                        <tbody className="divide-y divide-neutral-100">
                          {selectedGroups.map((g) => (
                            <tr key={g.trim_group}>
                              <td className="px-2 py-2 text-neutral-800">{g.trim_group}</td>
                              <td className="px-2 py-2 tabular-nums">{g.required}</td>
                              <td className="px-2 py-2 tabular-nums">{g.received}</td>
                              <td className="px-2 py-2"><span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${statusTone(g.status)}`}>{g.status}</span></td>
                              <td className="px-2 py-2 text-neutral-600">{g.reference ?? ''}</td>
                              <td className="px-2 py-2">{g.confirmed ? 'yes' : ''}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}

              <div className="mt-6">
                <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">Receipts for article</div>
                <div className="mt-2 space-y-2">
                  {receipts.filter((r) => r.article_id === selected.id).map((r) => (
                    <div key={`${r.article_id}|${r.trim_group}|${r.reference}`} className="flex items-center justify-between gap-3 rounded-lg border border-neutral-200 px-3 py-2 text-xs">
                      <div>
                        <div className="font-medium text-neutral-900">{r.trim_group} - {r.qty}</div>
                        <div className="text-neutral-500">{r.reference || 'no ref'} - by {r.entered_by}{r.confirmed ? ` - confirmed by ${r.confirmed_by ?? ''}` : ''}</div>
                      </div>
                      {!r.confirmed ? <button type="button" disabled={saving} onClick={() => void doConfirm(r)} className="rounded-md border border-neutral-300 px-2 py-1 font-medium text-neutral-800 disabled:opacity-50">Confirm</button> : <span className="text-emerald-700">Confirmed</span>}
                    </div>
                  ))}
                  {receipts.filter((r) => r.article_id === selected.id).length === 0 ? <p className="text-sm text-neutral-500">No receipts yet.</p> : null}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
