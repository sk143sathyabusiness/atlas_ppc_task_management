import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { exDateOf, exFactoryEta } from '../production/monthWeek'
import { localDay } from '../production/model'
import type { EngineArticle, TrackerState } from '../production/engineClient'
import { downloadTrackerHistory, syncTrackerHistory, uploadTrackerHistory } from '../production/engineClient'
import type { Assignment } from '../production/tasks'
import {
  type TrackerFilter, type TrackerFocus, type TrackerColumn, type TrackerFilters, type FilterScope, type PoTrackerRow, type StageEta,
  STATE_TONE, etaTone, focusState, istToday, normaliseState, poEtas, articleEtas, shortEta,
  TRACKER_COLUMNS, columnValue, displayRowsForWeek, emptyTrackerFilters, filterTrackerRows, scopedArticles, articleMatchesColumns, poTrackerRows,
} from '../production/tracker'

type Exporter = (articles: EngineArticle[], today: string) => void
const FOCUS: Array<{ id: TrackerFocus; label: string }> = [
  { id: 'all', label: 'All checks' }, { id: 'wh', label: 'WH + fabric' }, { id: 'cutting', label: 'Cutting' },
  { id: 'stitching', label: 'Stitching' }, { id: 'packing', label: 'Packing' }, { id: 'ex', label: 'Ex-factory' },
]
const FILTERS: Array<{ id: TrackerFilter; label: string }> = [
  { id: 'all', label: 'All' }, { id: 'breach', label: 'Breach' }, { id: 'watch', label: 'Watch' }, { id: 'ok', label: 'On track' }, { id: 'unknown', label: 'No data' },
]
export function downloadTrackerCsv(rows: string[][], headers: string[], name = 'po-tracker.csv') {
  const cell = (v: unknown) => { const t = v == null ? '' : String(v); return /^[=+\-@\t\r]/.test(t) || /[",\n]/.test(t) ? `"${t.replace(/"/g,'""').replace(/^[=+\-@\t\r]+/, '')}"` : t }
  const body = [headers, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([body], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url)
}
function StateChip({ state, text, title }: { state: TrackerState; text?: string; title?: string }) {
  const tone = STATE_TONE[state]
  return <span title={title} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold ${tone.chip}`}><span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} aria-hidden="true" />{text ?? tone.label}</span>
}
function ExEtaChip({ eta }: { eta: { exDate: string | null; ex: TrackerState; exDays: number | null; exLabel?: string } }) {
  const text = !eta.exDate
    ? (eta.ex === 'ok' ? 'Shipped' : 'No ETA')
    : eta.exDays == null
      ? eta.exDate
      : eta.exDays > 0
        ? `${eta.exDate} · ${eta.exDays}d late`
        : eta.exDays === 0
          ? `${eta.exDate} · Due today`
          : `${eta.exDate} · ${-eta.exDays}d left`
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATE_TONE[eta.ex].chip}`}><span className={`h-1.5 w-1.5 rounded-full ${STATE_TONE[eta.ex].dot}`} aria-hidden="true" />{text}</span>
}
function Kpi({ label, value, dot }: { label: string; value: number; dot: string }) {
  return <div className="rounded-xl border border-stone-200 bg-white px-3 py-2.5"><p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-stone-500"><span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden="true" />{label}</p><p className="mt-1 text-xl font-semibold tabular-nums tracking-tight text-stone-900">{value}</p></div>
}
function HistoryBar() {
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState(''); const [error, setError] = useState(''); const inputRef = useRef<HTMLInputElement>(null)
  async function run(action: () => Promise<string>) { setBusy(true); setError(''); setMessage(''); try { setMessage(await action()) } catch (e) { setError(e instanceof Error ? e.message : 'History action failed.') } finally { setBusy(false) } }
  async function sync() { await run(async () => { const r = await syncTrackerHistory(); return `Synced alert history. Open ${r.open}, breach ${r.breach}, watch ${r.watch}, new ${r.new}.` }) }
  async function upload(file: File | undefined) { if (!file) return; await run(async () => { const r = await uploadTrackerHistory(file); return `Loaded ${r.rows} history row${r.rows === 1 ? '' : 's'} from ${file.name}. ${r.overrides} override${r.overrides === 1 ? '' : 's'} restored.` }) }
  async function download() { setBusy(true); setError(''); setMessage(''); try { const blob = await downloadTrackerHistory(); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'alert-history.xlsx'; a.click(); URL.revokeObjectURL(url); setMessage('History Excel downloaded.') } catch (e) { setError(e instanceof Error ? e.message : 'Could not download history.') } finally { setBusy(false) } }
  return <div className="rounded-xl border border-stone-200 bg-stone-50 p-3"><div className="flex flex-wrap items-center gap-2">
    <button type="button" className="btn btn-primary btn-sm gap-1.5" disabled={busy} onClick={() => void sync()}>Sync alerts now</button>
    <button type="button" className="btn btn-secondary btn-sm gap-1.5" disabled={busy} onClick={() => void download()}>Download history Excel</button>
    <button type="button" className="btn btn-secondary btn-sm gap-1.5" disabled={busy} onClick={() => inputRef.current?.click()}>Load history Excel</button>
    <input ref={inputRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = '' }} />
    <Link to="/import-plan" className="text-xs font-medium text-brand-800 underline underline-offset-4">Connect the history file on Drive in Import plan</Link>
  </div>{message && <p role="status" className="mt-2 text-xs font-medium text-emerald-700">{message}</p>}{error && <p role="alert" className="mt-2 text-xs font-medium text-rose-700">{error}</p>}</div>
}
function EtaChips({ stages }: { stages?: StageEta[] }) {
  if (!stages?.length) return <span className="text-[11px] text-stone-400">No tasks</span>
  return <span className="flex flex-wrap gap-1">{stages.map((st) => { const tone = STATE_TONE[etaTone(st.eta)]; return <span key={st.department} title={`${st.department} - ${st.status}${st.assignee ? ` - ${st.assignee}` : ''}`} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${tone.chip}`}><span className={`h-1 w-1 rounded-full ${tone.dot}`} aria-hidden="true" />{st.department}: {shortEta(st.eta)}</span> })}</span>
}
function ColumnMenu({ label, values, draft, setDraft, onApply, onApplySort, onCancel, onClear }: { col: TrackerColumn; label: string; values: string[]; draft: { selected: string[] | null; search: string; sort: 'none'|'asc'|'desc' }; setDraft: (v: any) => void; onApply: () => void; onApplySort: (next: { selected: string[] | null; search: string; sort: 'none'|'asc'|'desc' }) => void; onCancel: () => void; onClear: () => void }) {
  const visible = values.filter(v => v.toLowerCase().includes(draft.search.toLowerCase())); const selected = new Set(draft.selected ?? values)
  return <div className="absolute left-0 top-full z-20 mt-1 w-64 rounded-xl border border-stone-200 bg-white p-2 shadow-lift text-[11px] normal-case tracking-normal">
    <div className="mb-2 flex gap-1"><button type="button" className="btn btn-secondary btn-sm px-2" onClick={() => { const next = { ...draft, sort: 'asc' as const }; setDraft(next); onApplySort(next) }}>Sort smallest to largest</button><button type="button" className="btn btn-secondary btn-sm px-2" onClick={() => { const next = { ...draft, sort: 'desc' as const }; setDraft(next); onApplySort(next) }}>Sort largest to smallest</button></div>
    <input aria-label={`Search ${label}`} className="input min-h-8 mb-2 text-[11px]" placeholder="Search" value={draft.search} onChange={e => setDraft({ ...draft, search: e.target.value })} />
    <div className="max-h-40 overflow-auto rounded border border-stone-100 p-1">
      <label className="flex items-center gap-2 px-1 py-1"><input type="checkbox" checked={draft.selected == null} onChange={() => setDraft({ ...draft, selected: draft.selected == null ? [] : null })} /> Select all</label>
      {visible.map(v => <label key={v} className="flex items-center gap-2 px-1 py-1"><input type="checkbox" checked={selected.has(v)} onChange={() => { const next = new Set(selected); if (next.has(v)) next.delete(v); else next.add(v); setDraft({ ...draft, selected: next.size === values.length ? null : [...next] }) }} /> <span className="truncate">{v}</span></label>)}
    </div>
    <div className="mt-2 flex items-center gap-2"><button type="button" className="btn btn-primary btn-sm" onClick={onApply}>Apply</button><button type="button" className="btn btn-secondary btn-sm" onClick={onCancel}>Cancel</button><button type="button" className="ml-auto text-stone-500 underline" onClick={onClear}>Clear</button></div>
  </div>
}
function PoRow({ row, active, onPick, etas }: { row: PoTrackerRow; active: boolean; onPick: () => void; etas?: StageEta[] }) {
  const ppChip = row.ppAgeDays == null ? <span className="inline-flex rounded-full bg-stone-100 px-2 py-0.5 text-[11px] text-stone-600">No PP</span> : <span className="text-xs font-medium tabular-nums text-stone-700">{row.ppAgeDays}d</span>
  const alertCount = row.alerts.length
  return <tr className={`align-middle transition-colors ${active ? 'bg-brand-50' : 'hover:bg-stone-50'}`}>
    <td className="px-3 py-2"><button type="button" aria-haspopup="dialog" aria-expanded={active} onClick={onPick} className="block text-left"><span className={`flex items-center gap-1 text-xs font-semibold ${active ? 'text-brand-800' : 'text-stone-900'} underline-offset-4 hover:underline`}>{row.po}</span><span className="block text-[10px] text-stone-500">{row.buyer} · {row.articles} art</span></button></td>
    <td className="px-2 py-2 text-right text-xs tabular-nums text-stone-700">{row.ordered.toLocaleString()}</td>
    <td className="whitespace-nowrap px-2 py-2">{ppChip}</td>
    <td className="px-2 py-2"><StateChip state={row.wh} text={row.wh === 'breach' ? 'WH short' : row.wh === 'ok' ? 'WH ok' : STATE_TONE[row.wh].label} /></td>
    <td className="px-2 py-2"><StateChip state={row.fabric} text={row.fabric === 'ok' ? 'Fabric ok' : row.fabric === 'watch' ? 'Fabric hold' : row.fabric === 'breach' ? 'Not ready' : STATE_TONE[row.fabric].label} /></td>
    <td className="px-2 py-2"><StateChip state={row.cutting} text={STATE_TONE[row.cutting].label} /></td>
    <td className="px-2 py-2"><StateChip state={row.stitching} text={STATE_TONE[row.stitching].label} /></td>
    <td className="px-2 py-2"><StateChip state={row.packing} text={STATE_TONE[row.packing].label} /></td>
    <td className="px-2 py-2"><ExEtaChip eta={row as any} /></td>
    <td className="px-2 py-2 whitespace-nowrap text-[11px] text-stone-700">{row.exDate || '—'}</td>
    <td className="px-2 py-2"><EtaChips stages={etas} /></td>
    <td className="px-2 py-2 whitespace-nowrap"><span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium ${row.plan_match === 'matched' ? 'bg-emerald-50 text-emerald-800' : row.plan_match === 'ambiguous' ? 'bg-amber-50 text-amber-800' : row.plan_match === 'missing' ? 'bg-rose-50 text-rose-800' : 'bg-stone-100 text-stone-500'}`}>{row.plan_match === 'matched' ? 'Plan matched' : row.plan_match === 'ambiguous' ? 'Plan ambiguous' : row.plan_match === 'missing' ? 'Plan missing' : '—'}</span></td>
    <td className="px-2 py-2">{alertCount > 0 ? <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-700">{row.breach > 0 && <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-rose-800">{row.breach} breach</span>}{row.watch > 0 && <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-amber-900">{row.watch} watch</span>}</span> : <span className="text-[11px] text-stone-600">None</span>}</td>
  </tr>
}
function PoDetail({ row, today, onClose, etas }: { row: PoTrackerRow; today: string; onClose: () => void; etas?: Map<string, StageEta[]> }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { const node = dialog.current!; const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; if (node.showModal) node.showModal(); else (node as any).open = true; return () => { node.close?.(); document.body.style.overflow = overflow } }, [])
  return <dialog ref={dialog} aria-label={`Articles in ${row.po}`} onCancel={onClose} className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-5xl overflow-y-auto bg-white px-4 pb-4 text-stone-900 shadow-lift backdrop:bg-stone-950/35">
    <header className="sticky top-0 mb-3 flex items-center justify-between gap-2 border-b border-stone-200 bg-white py-3"><div className="flex flex-wrap items-center gap-2"><h3 className="text-sm font-semibold">Articles in {row.po} <span className="font-normal text-stone-600">{row.buyer} · {row.items.length}</span></h3><ExEtaChip eta={row as any} /></div><button type="button" className="btn btn-ghost min-h-11" onClick={onClose}>Close</button></header>
    <div className="overflow-x-auto rounded-lg border border-stone-200 bg-white"><table className="w-full min-w-[760px] text-left text-xs"><thead><tr className="bg-stone-50 text-[10px] uppercase tracking-wide text-stone-500"><th className="px-2 py-1.5 font-medium">Article</th><th className="px-2 py-1.5 font-medium">ETA (EX)</th><th className="px-2 py-1.5 font-medium">Plan</th><th className="px-2 py-1.5 font-medium">WH / fabric</th><th className="px-2 py-1.5 font-medium">Cutting</th><th className="px-2 py-1.5 font-medium">Stitching</th><th className="px-2 py-1.5 font-medium">Packing</th><th className="px-2 py-1.5 font-medium">Task ETAs</th></tr></thead><tbody className="divide-y divide-stone-100">{row.items.map((r) => { const checks = r.tracker?.checks; const eta = exFactoryEta([r], today); return <tr key={r.id} className="align-top"><td className="px-2 py-1.5"><div className="font-medium text-stone-900">{r.article || r.id}</div><div className="text-[10px] text-stone-500">{[r.design_no, r.colour, r.size].filter(Boolean).join(' · ') || '—'}</div></td><td className="px-2 py-1.5"><ExEtaChip eta={eta} /></td><td className="px-2 py-1.5 text-[11px] text-stone-700">{r.plan_match || '—'}{r.plan_start ? ` ${r.plan_start}` : ''}</td><td className="px-2 py-1.5"><StateChip state={normaliseState(checks?.wh?.state)} text={checks?.wh?.label || STATE_TONE[normaliseState(checks?.wh?.state)].label} /></td><td className="px-2 py-1.5"><StateChip state={normaliseState(checks?.cutting?.state)} text={checks?.cutting?.label || STATE_TONE[normaliseState(checks?.cutting?.state)].label} /></td><td className="px-2 py-1.5"><StateChip state={normaliseState(checks?.stitching?.state)} text={checks?.stitching?.label || STATE_TONE[normaliseState(checks?.stitching?.state)].label} /></td><td className="px-2 py-1.5"><StateChip state={normaliseState(checks?.packing?.state)} text={checks?.packing?.label || STATE_TONE[normaliseState(checks?.packing?.state)].label} /></td><td className="px-2 py-1.5"><EtaChips stages={etas?.get(r.id)} /></td></tr> })}</tbody></table></div></dialog>
}
export function PoTrackerBoard({ articles, today = localDay(), onExport, limit = 120, showHistory = true, focus: initialFocus = 'all', po: initialPo = '', tasks = [], initialFocus: initialFocusAlias, initialPo: initialPoAlias, etas: etasProp }: { articles: EngineArticle[]; today?: string; onExport?: Exporter; limit?: number; showHistory?: boolean; focus?: TrackerFocus; po?: string; tasks?: Assignment[]; initialFocus?: TrackerFocus; initialPo?: string | null; etas?: { byPo: Map<string, StageEta[]>; byArticle: Map<string, StageEta[]> } }) {
  const resolvedFocus = initialFocusAlias ?? initialFocus
  const resolvedPo = initialPoAlias ?? initialPo
  const computedEtas = useMemo(() => ({ byPo: poEtas(articles, tasks), byArticle: articleEtas(tasks) }), [articles, tasks])
  const etas = etasProp ?? computedEtas
  const [focus, setFocus] = useState<TrackerFocus>(resolvedFocus); const [filter, setFilter] = useState<TrackerFilter>('all'); const [scope, setScope] = useState<FilterScope>('articles')
  const [po, setPo] = useState<string | null>(resolvedPo); const [search, setSearch] = useState(''); const [showAll, setShowAll] = useState(false); const [thisMonth, setThisMonth] = useState(false); const [weekWise, setWeekWise] = useState(false)
  const [colFilters, setColFilters] = useState<TrackerFilters>(emptyTrackerFilters()); const [openCol, setOpenCol] = useState<TrackerColumn | null>(null); const [draft, setDraft] = useState<any>(null)
  const todayDate = istToday(); const monthArticles = useMemo(() => !thisMonth ? articles : articles.filter(a => { const ex = exDateOf(a); return !!ex && ex.slice(0,7) === todayDate.slice(0,7) }), [articles, thisMonth, todayDate])
  const allRows = useMemo(() => poTrackerRows(monthArticles, today, etas.byPo), [monthArticles, today, etas.byPo])
  const filtered = useMemo(() => filterTrackerRows(allRows, focus, filter, search, colFilters), [allRows, focus, filter, search, colFilters])
  const exportArticles = useMemo(() => scopedArticles(filtered, colFilters, scope, etas.byPo), [filtered, colFilters, scope, etas.byPo])
  const displayRows = useMemo(() => scope === 'pos' ? filtered : filtered.map(row => ({ ...row, items: row.items.filter(a => articleMatchesColumns(a, colFilters, etas.byPo)) })).filter(row => row.items.length).map(row => ({ ...row, articles: row.items.length, ordered: row.items.reduce((s,a)=>s+(a.ordered??0),0) })), [filtered, scope, colFilters, etas.byPo])
  const counts = useMemo(() => { const totals = { breach: 0, watch: 0, ok: 0, unknown: 0, articles: 0, alerts: 0 }; for (const row of displayRows) { const state = focusState(row, focus); const key = state === 'info' ? 'ok' : state; totals[key]++; totals.articles += row.articles; totals.alerts += row.alerts.length } return totals }, [displayRows, focus])
  const poTotal = displayRows.length
  const poRows = limit && !showAll ? displayRows.slice(0, limit) : displayRows
  const weekRows = useMemo(() => displayRowsForWeek(poRows, weekWise), [poRows, weekWise])
  useEffect(() => { setPo(resolvedPo) }, [resolvedPo]); useEffect(() => { setFocus(resolvedFocus) }, [resolvedFocus])
  const selected = po && displayRows.find(row => row.key === po.trim().toUpperCase() || row.po.toUpperCase() === po.trim().toUpperCase())
  return <section aria-label="PO tracker" className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-sm font-semibold tracking-tight text-stone-900">PO tracker: five checks against ex-factory</h3><p className="mt-0.5 max-w-3xl text-xs text-stone-500">Excel-style column filters. Scope switches between matching articles and whole matching POs. Export uses the filtered rows.</p></div>
      <div className="flex flex-wrap gap-1 rounded-xl bg-stone-100 p-1 text-xs">{FOCUS.map((f) => <button key={f.id} type="button" aria-pressed={focus === f.id} onClick={() => setFocus(f.id)} className={`min-h-9 rounded-lg px-2.5 font-medium transition ${focus === f.id ? 'bg-white text-stone-900 shadow-sm ring-1 ring-stone-200' : 'text-stone-500 hover:text-stone-800'}`}>{f.label}</button>)}<button type="button" aria-pressed={thisMonth} onClick={() => setThisMonth(!thisMonth)} className={`min-h-9 rounded-lg px-2.5 font-medium transition ${thisMonth ? 'bg-white text-stone-900 shadow-sm ring-1 ring-stone-200' : 'text-stone-500 hover:text-stone-800'}`}>This month</button><button type="button" aria-pressed={weekWise} onClick={() => setWeekWise(!weekWise)} className={`min-h-9 rounded-lg px-2.5 font-medium transition ${weekWise ? 'bg-white text-stone-900 shadow-sm ring-1 ring-stone-200' : 'text-stone-500 hover:text-stone-800'}`}>Week-wise</button></div></div>
    {showHistory && <HistoryBar />}
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5"><Kpi label="POs" value={poTotal} dot="bg-stone-500" /><Kpi label="Breach" value={counts.breach} dot="bg-rose-500" /><Kpi label="Watch" value={counts.watch} dot="bg-amber-500" /><Kpi label="On track" value={counts.ok} dot="bg-emerald-500" /><Kpi label="No data" value={counts.unknown} dot="bg-stone-400" /></div>
    <div className="flex flex-wrap items-center gap-2"><div className="flex flex-wrap gap-1 rounded-xl bg-stone-100 p-1 text-[11px]">{FILTERS.map((f) => <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)} className={`min-h-8 rounded-lg px-2.5 font-medium transition ${filter === f.id ? 'bg-white text-stone-900 shadow-sm ring-1 ring-stone-200' : 'text-stone-500 hover:text-stone-800'}`}>{f.label}</button>)}</div>
      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search buyer, PO, article, design, colour, size" aria-label="Search tracked articles" className="input min-h-9 max-w-xs text-xs" />
      <div className="flex rounded-xl bg-stone-100 p-1 text-[11px]"><button type="button" aria-pressed={scope==='articles'} onClick={() => setScope('articles')} className={`min-h-8 rounded-lg px-2.5 font-medium ${scope==='articles'?'bg-white text-stone-900 shadow-sm ring-1 ring-stone-200':'text-stone-500'}`}>Matching articles</button><button type="button" aria-pressed={scope==='pos'} onClick={() => setScope('pos')} className={`min-h-8 rounded-lg px-2.5 font-medium ${scope==='pos'?'bg-white text-stone-900 shadow-sm ring-1 ring-stone-200':'text-stone-500'}`}>Whole POs</button></div>
      <span className="text-[11px] tabular-nums text-stone-500">{counts.articles} of {articles.length} articles · {counts.alerts} alerts</span>
      {(search || filter !== 'all' || Object.values(colFilters).some(f => f.selected || f.search || f.sort !== 'none')) && <button type="button" className="text-[11px] font-medium text-brand-800 underline underline-offset-4" onClick={() => { setSearch(''); setFilter('all'); setColFilters(emptyTrackerFilters()); setOpenCol(null) }}>Clear filters</button>}
      {onExport && <button type="button" className="btn btn-primary ml-auto min-h-9 gap-2" disabled={!exportArticles.length} onClick={() => onExport(exportArticles, today)}>Export CSV</button>}
    </div>
    <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white"><table className="w-full min-w-[1100px] text-left text-xs"><thead><tr className="bg-stone-50 text-[10px] uppercase tracking-wide text-stone-500">{TRACKER_COLUMNS.map(col => { const active = !!(colFilters[col.id].selected || colFilters[col.id].search || colFilters[col.id].sort !== 'none'); const values = [...new Set(allRows.map(r => columnValue(r, col.id)))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'})); return <th key={col.id} className="relative px-2 py-2 font-medium"><button type="button" aria-label={`Filter ${col.label}`} className={`inline-flex items-center gap-1 ${active ? 'text-brand-800' : ''}`} onClick={() => { setOpenCol(openCol===col.id ? null : col.id); setDraft({ ...colFilters[col.id] }) }}><span>{col.label}</span><span aria-hidden="true">{active ? '?' : '?'}</span></button>{openCol===col.id && draft && <ColumnMenu col={col.id} label={col.label} values={values} draft={draft} setDraft={setDraft} onApply={() => { setColFilters(f => ({ ...f, [col.id]: draft })); setOpenCol(null) }} onApplySort={(next) => { setColFilters(f => ({ ...f, [col.id]: next })); setOpenCol(null) }} onCancel={() => setOpenCol(null)} onClear={() => { setColFilters(f => ({ ...f, [col.id]: { selected:null, search:'', sort:'none' } })); setOpenCol(null) }} />}</th> })}</tr></thead>
      <tbody className="divide-y divide-stone-100">{weekRows.map((entry) => entry.kind === 'week' ? <tr key={`week-${entry.key}`}><td colSpan={13} className="px-3 py-2 bg-stone-50 text-[10px] uppercase tracking-wide text-stone-500 font-medium border-b border-stone-200">{entry.label} ({entry.rows.length} PO{entry.rows.length === 1 ? '' : 's'})</td></tr> : <PoRow key={entry.row.key} row={entry.row} active={!!selected && selected.key === entry.row.key} etas={etas.byPo.get(entry.row.key)} onPick={() => setPo(entry.row.key)} />)}{!weekRows.length && <tr><td colSpan={13} className="px-3 py-6 text-center text-xs text-stone-500">No POs match this view.</td></tr>}</tbody></table></div>
    {limit && poTotal > limit && <button type="button" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)} className="min-h-9 text-xs font-medium text-brand-800 underline underline-offset-4">{showAll ? 'Show fewer POs' : `Show all ${poTotal} POs`}</button>}
    {selected && <PoDetail row={selected} today={today} etas={etas?.byArticle} onClose={() => setPo(null)} />}
  </section>
}








