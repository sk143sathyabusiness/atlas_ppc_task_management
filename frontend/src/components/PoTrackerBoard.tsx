import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { EngineArticle, TrackerState } from '../production/engineClient'
import { downloadTrackerHistory, syncTrackerHistory, uploadTrackerHistory } from '../production/engineClient'
import {
  STATE_TONE, etaTone, flattenAlerts, focusState, matchesTrackerFilter, normaliseState, poTrackerRows, shortEta,
  type PoTrackerRow, type StageEta, type TrackerFilter, type TrackerFocus,
} from '../production/tracker'
import { Icon } from './icons'

const FOCUS: { id: TrackerFocus; label: string }[] = [
  { id: 'all', label: 'All checks' },
  { id: 'wh', label: 'WH + fabric' },
  { id: 'cutting', label: 'Cutting' },
  { id: 'stitching', label: 'Stitching' },
  { id: 'packing', label: 'Packing' },
  { id: 'ex', label: 'Ex-factory' },
]

const FILTERS: { id: TrackerFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'breach', label: 'Breach' },
  { id: 'watch', label: 'Watch' },
  { id: 'ok', label: 'OK' },
  { id: 'unknown', label: 'No data' },
]

function StateChip({ state, text, title }: { state: TrackerState; text: string; title?: string }) {
  const tone = STATE_TONE[normaliseState(state)]
  return <span title={title} className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${tone.chip}`}>
    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${tone.dot}`} aria-hidden="true" />
    {text}
  </span>
}

function Kpi({ label, value, dot }: { label: string; value: number; dot: string }) {
  return <div className="rounded-xl border border-stone-200 bg-white p-3 shadow-sm">
    <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-stone-500">
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />{label}
    </p>
    <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight text-stone-900">{value.toLocaleString()}</p>
  </div>
}

function HistoryBar({ onSynced }: { onSynced?: () => void }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  async function sync() {
    setBusy(true); setError(''); setMessage('')
    try {
      const res = await syncTrackerHistory()
      setMessage(`Synced. ${res.open} open alerts (${res.breach} breach, ${res.watch} watch), ${res.new} new today.`)
      onSynced?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed')
    } finally { setBusy(false) }
  }

  async function download() {
    setBusy(true); setError('')
    try {
      const blob = await downloadTrackerHistory()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `ppc_po_alert_history_${new Date().toISOString().slice(0, 10)}.xlsx`
      a.click()
      URL.revokeObjectURL(url)
      setMessage('History Excel downloaded. Save it to your Drive folder.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed')
    } finally { setBusy(false) }
  }

  async function upload(file: File | undefined) {
    if (!file) return
    setBusy(true); setError(''); setMessage('')
    try {
      const res = await uploadTrackerHistory(file)
      setMessage(`Loaded history Excel: ${res.rows} rows, ${res.overrides} trim-stage overrides.`)
      onSynced?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
    } finally { setBusy(false) }
  }

  return <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="btn btn-primary btn-sm gap-1.5" disabled={busy} onClick={() => void sync()}>
        <Icon name="refresh" size={14} className={busy ? 'animate-spin' : ''} /> Sync alerts now
      </button>
      <button type="button" className="btn btn-secondary btn-sm gap-1.5" disabled={busy} onClick={() => void download()}>
        <Icon name="archive" size={14} /> Download history Excel
      </button>
      <button type="button" className="btn btn-secondary btn-sm gap-1.5" disabled={busy} onClick={() => inputRef.current?.click()}>
        <Icon name="layers" size={14} /> Load history Excel
      </button>
      <input ref={inputRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = '' }} />
      <Link to="/import-plan" className="text-xs font-medium text-brand-800 underline underline-offset-4">Connect the history file on Drive in Import plan</Link>
    </div>
    <p className="mt-2 text-[11px] leading-4 text-stone-500">
      History is one Excel workbook with two sheets: <strong>History</strong> (open and closed alerts, ack by/at) and <strong>TrimStages</strong> (trim group to cutting, stitching or packing). Edit it in Excel and keep it on Drive. Load the updated file here to apply your changes.
    </p>
    {message && <p role="status" className="mt-2 text-xs font-medium text-emerald-700">{message}</p>}
    {error && <p role="alert" className="mt-2 text-xs font-medium text-rose-700">{error}</p>}
  </div>
}

function EtaChips({ stages }: { stages?: StageEta[] }) {
  if (!stages?.length) return <span className="text-[11px] text-stone-400">No tasks</span>
  return <span className="flex flex-wrap gap-1">
    {stages.map((st) => {
      const tone = STATE_TONE[etaTone(st.eta)]
      return <span key={st.department} title={`${st.department} · ${st.status}${st.assignee ? ` · ${st.assignee}` : ''}`}
        className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${tone.chip}`}>
        <span className={`h-1 w-1 rounded-full ${tone.dot}`} aria-hidden="true" />
        {st.department}: {shortEta(st.eta)}
      </span>
    })}
  </span>
}

function PoRow({ row, active, onPick, focus, etas }: { row: PoTrackerRow; active: boolean; onPick: () => void; focus: TrackerFocus; etas?: StageEta[] }) {
  const exText = row.exOverdue && row.exDays != null ? `ETA ${row.exDate ?? '—'} · +${row.exDays}d late`
    : row.ex === 'ok' ? `ETA ${row.exDate ?? 'done'} · Shipped`
    : row.ex === 'info' ? `ETA ${row.exDate ?? '—'}`
    : row.ex === 'watch' ? `ETA ${row.exDate ?? '—'} · at risk`
    : row.ex === 'unknown' ? 'No ETA (EX)'
    : `ETA ${row.exDate ?? '—'} · ${STATE_TONE[row.ex].label}`
  const ppChip = row.ppAgeDays == null
    ? <span className="inline-flex rounded-full bg-stone-100 px-2 py-0.5 text-[11px] text-stone-600">No PP</span>
    : <span className="text-xs font-medium tabular-nums text-stone-700">{row.ppAgeDays}d</span>
  const alertCount = row.alerts.length
  return <tr className={`align-middle transition-colors ${active ? 'bg-brand-50' : 'hover:bg-stone-50'}`}>
    <td className="px-3 py-2">
      <button type="button" aria-pressed={active} onClick={onPick} className="block text-left">
        <span className={`flex items-center gap-1 text-xs font-semibold ${active ? 'text-brand-800' : 'text-stone-900'} underline-offset-4 hover:underline`}>
          {row.po}{active && <Icon name="check" size={12} />}
        </span>
        <span className="block text-[10px] text-stone-500">{row.buyer} · {row.articles} art</span>
      </button>
    </td>
    <td className="px-2 py-2 text-right text-xs tabular-nums text-stone-700">{row.ordered.toLocaleString()}</td>
    <td className="whitespace-nowrap px-2 py-2">{ppChip}</td>
    <td className={`px-2 py-2 ${focus === 'wh' ? 'bg-amber-50/40' : ''}`}><StateChip state={row.wh} text={row.wh === 'breach' ? 'WH short' : row.wh === 'ok' ? 'WH ok' : STATE_TONE[row.wh].label} /></td>
    <td className={`px-2 py-2 ${focus === 'wh' ? 'bg-amber-50/40' : ''}`}><StateChip state={row.fabric} text={row.fabric === 'ok' ? 'Fabric ok' : row.fabric === 'watch' ? 'Fabric hold' : row.fabric === 'breach' ? 'Not ready' : STATE_TONE[row.fabric].label} /></td>
    <td className={`px-2 py-2 ${focus === 'cutting' ? 'bg-amber-50/40' : ''}`}><StateChip state={row.cutting} text={STATE_TONE[row.cutting].label} /></td>
    <td className={`px-2 py-2 ${focus === 'stitching' ? 'bg-amber-50/40' : ''}`}><StateChip state={row.stitching} text={STATE_TONE[row.stitching].label} /></td>
    <td className={`px-2 py-2 ${focus === 'packing' ? 'bg-amber-50/40' : ''}`}><StateChip state={row.packing} text={STATE_TONE[row.packing].label} /></td>
    <td className={`px-2 py-2 ${focus === 'ex' ? 'bg-amber-50/40' : ''}`}><StateChip state={row.ex} text={exText} /></td>
    <td className="px-2 py-2"><EtaChips stages={etas} /></td>
    <td className="px-2 py-2">
      {alertCount > 0
        ? <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-700">
            {row.breach > 0 && <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-rose-800">{row.breach} breach</span>}
            {row.watch > 0 && <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-amber-900">{row.watch} watch</span>}
          </span>
        : <span className="text-[11px] text-emerald-700">Clear</span>}
    </td>
  </tr>
}

function PoDetail({ articles, poKey, onClose, etas }: { articles: EngineArticle[]; poKey: string; onClose: () => void; etas?: Map<string, StageEta[]> }) {
  const rows = useMemo(() => articles.filter((a) => `${String(a.buyer ?? '').trim().toUpperCase()}|${String(a.po ?? '').trim().toUpperCase()}` === poKey), [articles, poKey])
  const alerts = useMemo(() => flattenAlerts(rows), [rows])
  return <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-3">
    <div className="mb-2 flex items-center justify-between gap-2">
      <p className="text-xs font-semibold text-stone-900">Articles in {rows[0]?.po || 'this PO'} <span className="ml-1 font-normal text-stone-500">{rows.length}</span></p>
      <button type="button" className="min-h-8 text-xs font-medium text-stone-600 underline underline-offset-4" onClick={onClose}>Close</button>
    </div>
    {alerts.length > 0 && <ul className="mb-3 space-y-1">
      {alerts.map((al) => <li key={al.id} className="flex flex-wrap items-center gap-2 text-xs">
        <StateChip state={al.severity} text={STATE_TONE[al.severity].label} />
        <span className="font-medium text-stone-900">{al.label}</span>
        <span className="text-stone-600">{al.article}: {al.detail}</span>
      </li>)}
    </ul>}
    <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white">
      <table className="w-full min-w-[760px] text-left text-xs">
        <thead>
          <tr className="bg-stone-50 text-[10px] uppercase tracking-wide text-stone-500">
            <th className="px-2 py-1.5 font-medium">Article</th>
            <th className="px-2 py-1.5 font-medium">ETA (EX)</th>
            <th className="px-2 py-1.5 font-medium">WH</th>
            <th className="px-2 py-1.5 font-medium">Fabric</th>
            <th className="px-2 py-1.5 font-medium">Cutting</th>
            <th className="px-2 py-1.5 font-medium">Stitching</th>
            <th className="px-2 py-1.5 font-medium">Packing (PO / target)</th>
            <th className="px-2 py-1.5 font-medium">EX check</th>
            <th className="px-2 py-1.5 font-medium">Task ETA</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {rows.map((a) => {
            const t = a.tracker
            if (!t) return <tr key={a.id}><td className="px-2 py-2" colSpan={9}>{a.article || a.id}: no tracker data</td></tr>
            return <tr key={a.id}>
              <td className="px-2 py-2">
                <p className="font-semibold text-stone-900">{a.article || a.id}</p>
                <p className="text-[10px] text-stone-500">{[a.design_no, a.colour, a.size].filter(Boolean).join(' · ')}</p>
              </td>
              <td className="whitespace-nowrap px-2 py-2 tabular-nums text-stone-700">{a.ex_factory ?? a.ex ?? '—'}</td>
              <td className="px-2 py-2"><StateChip state={t.checks.wh.state} text={t.checks.wh.label} /></td>
              <td className="px-2 py-2"><StateChip state={t.checks.fabric.state} text={t.checks.fabric.label} title={t.checks.fabric.status ?? undefined} /></td>
              <td className="px-2 py-2"><StateChip state={t.checks.cutting.state} text={t.checks.cutting.label} title={`Trims: ${t.checks.cutting.trims.state}`} /></td>
              <td className="px-2 py-2"><StateChip state={t.checks.stitching.state} text={t.checks.stitching.label} title={`Trims: ${t.checks.stitching.trims.state}`} /></td>
              <td className="px-2 py-2">
                <div className="flex flex-wrap gap-1">
                  <StateChip state={t.checks.packing.vs_po.state} text={`PO ${t.checks.packing.vs_po.label}`} />
                  <StateChip state={t.checks.packing.vs_target.state} text={`Tgt ${t.checks.packing.vs_target.label}`} />
                </div>
              </td>
              <td className="px-2 py-2"><StateChip state={t.checks.ex.state} text={t.checks.ex.label} /></td>
              <td className="px-2 py-2"><EtaChips stages={etas?.get(a.id)} /></td>
            </tr>
          })}
        </tbody>
      </table>
    </div>
  </div>
}

export function PoTrackerBoard({ articles, initialFocus = 'all', initialPo = null, limit, showHistory = true, etas }: {
  articles: EngineArticle[]
  initialFocus?: TrackerFocus
  initialPo?: string | null
  limit?: number
  showHistory?: boolean
  /** Task ETAs per PO key and per article id (from ppc_assignments). */
  etas?: { byPo?: Map<string, StageEta[]>; byArticle?: Map<string, StageEta[]> }
}) {
  const [focus, setFocus] = useState<TrackerFocus>(initialFocus)
  const [filter, setFilter] = useState<TrackerFilter>('all')
  const [po, setPo] = useState<string | null>(initialPo)
  const [search, setSearch] = useState('')
  const [showAll, setShowAll] = useState(false)

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return articles.filter((a) => {
      if (!matchesTrackerFilter(a, focus, filter)) return false
      if (!needle) return true
      return [a.buyer, a.po, a.article, a.design_no, a.design, a.colour, a.size].join(' ').toLowerCase().includes(needle)
    })
  }, [articles, focus, filter, search])

  const poRows = useMemo(() => {
    const rows = poTrackerRows(filtered)
    return limit && !showAll ? rows.slice(0, limit) : rows
  }, [filtered, limit, showAll])

  const alerts = useMemo(() => flattenAlerts(filtered), [filtered])
  const counts = useMemo(() => ({
    breach: filtered.filter((a) => focusState(a, focus) === 'breach').length,
    watch: filtered.filter((a) => focusState(a, focus) === 'watch').length,
    ok: filtered.filter((a) => ['ok', 'info'].includes(focusState(a, focus))).length,
    unknown: filtered.filter((a) => focusState(a, focus) === 'unknown').length,
  }), [filtered, focus])

  const poTotal = poTrackerRows(filtered).length

  return <section aria-label="PO tracker" className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="text-sm font-semibold tracking-tight text-stone-900">PO tracker: five checks against ex-factory</h3>
        <p className="mt-0.5 max-w-3xl text-xs text-stone-500">
          Per PO: WH qty and fabric, cutting against trims, stitching against trims, packing against PO qty and packing target, all against the ex-factory date.
          Colours: green = on track, blue = ahead, amber = watch, red = breach, grey = no data.
        </p>
      </div>
      <div className="flex flex-wrap gap-1 rounded-xl bg-stone-100 p-1 text-xs">
        {FOCUS.map((f) => <button key={f.id} type="button" aria-pressed={focus === f.id} onClick={() => setFocus(f.id)}
          className={`min-h-9 rounded-lg px-2.5 font-medium transition ${focus === f.id ? 'bg-white text-stone-900 shadow-sm ring-1 ring-stone-200' : 'text-stone-500 hover:text-stone-800'}`}>{f.label}</button>)}
      </div>
    </div>

    {showHistory && <HistoryBar />}

    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      <Kpi label="POs" value={poTotal} dot="bg-stone-500" />
      <Kpi label="Breach" value={counts.breach} dot="bg-rose-500" />
      <Kpi label="Watch" value={counts.watch} dot="bg-amber-500" />
      <Kpi label="On track" value={counts.ok} dot="bg-emerald-500" />
      <Kpi label="No data" value={counts.unknown} dot="bg-stone-400" />
    </div>

    <div className="flex flex-wrap items-center gap-2">
      <div className="flex flex-wrap gap-1 rounded-xl bg-stone-100 p-1 text-[11px]">
        {FILTERS.map((f) => <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}
          className={`min-h-8 rounded-lg px-2.5 font-medium transition ${filter === f.id ? 'bg-white text-stone-900 shadow-sm ring-1 ring-stone-200' : 'text-stone-500 hover:text-stone-800'}`}>{f.label}</button>)}
      </div>
      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search buyer, PO, article, design, colour, size"
        aria-label="Search tracked articles"
        className="input min-h-9 max-w-xs text-xs" />
      <span className="text-[11px] tabular-nums text-stone-500">{filtered.length} of {articles.length} articles · {alerts.length} alerts</span>
      {(search || filter !== 'all') && <button type="button" className="text-[11px] font-medium text-brand-800 underline underline-offset-4" onClick={() => { setSearch(''); setFilter('all') }}>Clear filters</button>}
    </div>

    <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
      <table className="w-full min-w-[900px] text-left text-xs">
        <thead>
          <tr className="bg-stone-50 text-[10px] uppercase tracking-wide text-stone-500">
            <th className="px-3 py-2 font-medium">PO / Buyer</th>
            <th className="px-2 py-2 text-right font-medium">Ordered</th>
            <th className="px-2 py-2 font-medium">PP age</th>
            <th className="px-2 py-2 font-medium">WH</th>
            <th className="px-2 py-2 font-medium">Fabric</th>
            <th className="px-2 py-2 font-medium">Cutting</th>
            <th className="px-2 py-2 font-medium">Stitching</th>
            <th className="px-2 py-2 font-medium">Packing</th>
            <th className="px-2 py-2 font-medium">ETA (ex-factory)</th>
            <th className="px-2 py-2 font-medium">Task ETA (all stages)</th>
            <th className="px-2 py-2 font-medium">Alerts</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {poRows.map((row) => <PoRow key={row.key} row={row} focus={focus} active={po === row.key} etas={etas?.byPo?.get(row.key)} onPick={() => setPo((prev) => prev === row.key ? null : row.key)} />)}
          {!poRows.length && <tr><td colSpan={11} className="px-3 py-6 text-center text-xs text-stone-500">No POs match this view.</td></tr>}
        </tbody>
      </table>
    </div>
    {limit && poTotal > limit && <button type="button" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}
      className="min-h-9 text-xs font-medium text-brand-800 underline underline-offset-4">{showAll ? 'Show fewer POs' : `Show all ${poTotal} POs`}</button>}

    {po && <PoDetail articles={filtered} poKey={po} etas={etas?.byArticle} onClose={() => setPo(null)} />}
  </section>
}
