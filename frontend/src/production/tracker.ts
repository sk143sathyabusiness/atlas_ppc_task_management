import type { EngineArticle } from './engineClient'
import type { Assignment } from './tasks'
import { localDay } from './model'
import { cellText, exDateOf, exFactoryEta, groupByPo, poKeyOf, mondayOf, weekLabel, type ExEta } from './monthWeek'

export type TrackerFocus = 'all' | 'wh' | 'cutting' | 'stitching' | 'packing' | 'ex'
export type TrackerFilter = 'all' | 'breach' | 'watch' | 'ok' | 'unknown'
export type FilterScope = 'articles' | 'pos'
export type TrackerColumn = 'po' | 'ordered' | 'ppAge' | 'wh' | 'fabric' | 'cutting' | 'stitching' | 'packing' | 'ex' | 'exDate' | 'taskEta' | 'plan' | 'alerts'

type SortKind = 'none' | 'asc' | 'desc'
export type ColumnFilter = { selected: string[] | null; search: string; sort: SortKind }
export type TrackerFilters = Record<TrackerColumn, ColumnFilter>

export const STATE_RANK: Record<TrackerState, number> = { ok: 0, info: 1, unknown: 2, watch: 3, breach: 4 }

export const STATE_TONE: Record<TrackerState, { chip: string; dot: string; label: string }> = {
  ok: { chip: 'bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200', dot: 'bg-emerald-500', label: 'OK' },
  info: { chip: 'bg-sky-50 text-sky-800 ring-1 ring-inset ring-sky-200', dot: 'bg-sky-500', label: 'On track' },
  watch: { chip: 'bg-amber-50 text-amber-900 ring-1 ring-inset ring-amber-200', dot: 'bg-amber-500', label: 'Watch' },
  breach: { chip: 'bg-rose-50 text-rose-800 ring-1 ring-inset ring-rose-200', dot: 'bg-rose-500', label: 'Breach' },
  unknown: { chip: 'bg-stone-100 text-stone-600 ring-1 ring-inset ring-stone-200', dot: 'bg-stone-400', label: 'No data' },
}

export function normaliseState(state: string | null | undefined): TrackerState {
  if (state === 'ok' || state === 'info' || state === 'watch' || state === 'breach' || state === 'unknown') return state
  return 'unknown'
}

export function worstState(states: Array<string | null | undefined>): TrackerState {
  let best: TrackerState = 'ok'
  for (const raw of states) {
    if (raw == null) continue
    const s = normaliseState(raw)
    if (STATE_RANK[s] > STATE_RANK[best]) best = s
  }
  return best
}

/** State of the check in focus. `all` takes the worst check. */
export function focusState(article: EngineArticle | PoTrackerRow, focus: TrackerFocus): TrackerState {
  if ('items' in article) {
    if (focus === 'all') return article.state
    if (focus === 'wh') return worstState([article.wh, article.fabric])
    return article[focus]
  }
  if (focus === 'ex') return exFactoryEta([article]).ex
  const t = article.tracker
  if (!t?.checks) return 'unknown'
  if (focus === 'all') return normaliseState(t.state)
  if (focus === 'wh') return worstState([normaliseState(t.checks.wh?.state), normaliseState(t.checks.fabric?.state)])
  return normaliseState(t.checks[focus]?.state)
}

export function matchesTrackerFilter(article: EngineArticle | PoTrackerRow, focus: TrackerFocus, filter: TrackerFilter): boolean {
  if (filter === 'all') return true
  const state = focusState(article, focus)
  if (filter === 'ok') return state === 'ok' || state === 'info'
  if (filter === 'watch') return state === 'watch' || state === 'breach'
  return state === filter
}

export type FlatAlert = {
  id: string
  key: string
  poKey: string
  articleId: string
  po: string
  buyer: string
  article: string
  designNo: string
  label: string
  severity: TrackerState
  detail: string
}

export function flattenAlerts(articles: EngineArticle[]): FlatAlert[] {
  const out: FlatAlert[] = []
  for (const a of articles) {
    for (const alert of a.tracker?.alerts ?? []) {
      out.push({
        id: `${a.id}|${alert.key}`,
        key: alert.key,
        poKey: poKeyOf(a),
        articleId: a.id,
        po: cellText(a.po) || 'No PO',
        buyer: cellText(a.buyer) || '-',
        article: cellText(a.article) || a.id,
        designNo: cellText(a.design_no),
        label: alert.label,
        severity: normaliseState(alert.severity),
        detail: alert.detail,
      })
    }
  }
  return out.sort((x, y) => STATE_RANK[y.severity] - STATE_RANK[x.severity] || x.po.localeCompare(y.po, undefined, { numeric: true }))
}

export type PoTrackerRow = ExEta & {
  key: string
  items: EngineArticle[]
  po: string
  buyer: string
  articles: number
  ordered: number
  packed: number
  state: TrackerState
  wh: TrackerState
  fabric: TrackerState
  cutting: TrackerState
  stitching: TrackerState
  packing: TrackerState
  ppAgeDays: number | null
  exOverdue: boolean
  breach: number
  watch: number
  alerts: FlatAlert[]
  taskEta: string | null
  plan_match: 'matched' | 'ambiguous' | 'missing' | null
  plan_start: string | null
  plan_end: string | null
}

export const TRACKER_COLUMNS: Array<{ id: TrackerColumn; label: string; kind: 'text' | 'number' | 'date' | 'state' }> = [
  { id: 'po', label: 'PO / Buyer', kind: 'text' },
  { id: 'ordered', label: 'Ordered', kind: 'number' },
  { id: 'ppAge', label: 'PP age', kind: 'number' },
  { id: 'wh', label: 'WH', kind: 'state' },
  { id: 'fabric', label: 'Fabric', kind: 'state' },
  { id: 'cutting', label: 'Cutting', kind: 'state' },
  { id: 'stitching', label: 'Stitching', kind: 'state' },
  { id: 'packing', label: 'Packing', kind: 'state' },
  { id: 'ex', label: 'ETA (ex-factory)', kind: 'state' },
  { id: 'exDate', label: 'Ex date', kind: 'date' },
  { id: 'taskEta', label: 'Task ETA', kind: 'date' },
  { id: 'plan', label: 'Plan match', kind: 'text' },
  { id: 'alerts', label: 'Alerts', kind: 'number' },
]

export function emptyTrackerFilters(): TrackerFilters {
  const out = {} as TrackerFilters
  for (const c of TRACKER_COLUMNS) out[c.id] = { selected: null, search: '', sort: 'none' }
  return out
}

export function columnKind(col: TrackerColumn) {
  return TRACKER_COLUMNS.find(c => c.id === col)!.kind
}

const BLANK = '(Blanks)'
function norm(value: string | number | null | undefined): string {
  if (value == null || value === '') return BLANK
  return String(value)
}
function parseNumber(value: string): number | null {
  const n = Number(String(value).replace(/,/g, ''))
  return Number.isFinite(n) ? n : null
}
function planLabel(v: PoTrackerRow['plan_match']) {
  return v === 'matched' ? 'Plan matched' : v === 'ambiguous' ? 'Plan ambiguous' : v === 'missing' ? 'Plan missing' : BLANK
}

export function columnValue(row: PoTrackerRow, col: TrackerColumn): string {
  switch (col) {
    case 'po': return `${row.po} ${row.buyer}`
    case 'ordered': return String(row.ordered)
    case 'ppAge': return row.ppAgeDays == null ? BLANK : String(row.ppAgeDays)
    case 'wh': return STATE_TONE[row.wh].label
    case 'fabric': return STATE_TONE[row.fabric].label
    case 'cutting': return STATE_TONE[row.cutting].label
    case 'stitching': return STATE_TONE[row.stitching].label
    case 'packing': return STATE_TONE[row.packing].label
    case 'ex': return row.exDate ? row.exDate : BLANK
    case 'exDate': return row.exDate || BLANK
    case 'taskEta': return row.taskEta || BLANK
    case 'plan': return planLabel(row.plan_match)
    case 'alerts': return String(row.alerts.length)
  }
}

export function sortRows(rows: PoTrackerRow[], filters: TrackerFilters): PoTrackerRow[] {
  const active = TRACKER_COLUMNS.find(c => filters[c.id].sort !== 'none')
  if (!active) return rows
  const dir = filters[active.id].sort === 'desc' ? -1 : 1
  const kind = active.kind
  return [...rows].sort((a, b) => {
    const av = columnValue(a, active.id)
    const bv = columnValue(b, active.id)
    if (av === BLANK && bv === BLANK) return 0
    if (av === BLANK) return 1
    if (bv === BLANK) return -1
    let cmp = 0
    if (kind === 'number') cmp = (parseNumber(av) ?? 0) - (parseNumber(bv) ?? 0)
    else cmp = av.localeCompare(bv, undefined, { numeric: true, sensitivity: 'base' })
    return cmp * dir || a.po.localeCompare(b.po, undefined, { numeric: true })
  })
}

export function applyColumnFilters(rows: PoTrackerRow[], filters: TrackerFilters): PoTrackerRow[] {
  return rows.filter(row => TRACKER_COLUMNS.every(c => {
    const f = filters[c.id]
    const value = columnValue(row, c.id)
    if (f.search && !value.toLowerCase().includes(f.search.toLowerCase())) return false
    if (f.selected && !f.selected.includes(value)) return false
    return true
  }))
}

export function filterTrackerRows(rows: PoTrackerRow[], focus: TrackerFocus, filter: TrackerFilter, search: string, filters: TrackerFilters): PoTrackerRow[] {
  const needle = search.trim().toLowerCase()
  const base = rows.filter(row => matchesTrackerFilter(row, focus, filter) && (!needle || row.items.some(a =>
    [a.buyer, a.po, a.article, a.design_no, a.design, a.colour, a.size].join(' ').toLowerCase().includes(needle))))
  return sortRows(applyColumnFilters(base, filters), filters)
}

export function articleMatchesColumns(article: EngineArticle, filters: TrackerFilters, poEtasByKey: Map<string, StageEta[]>): boolean {
  const row = poTrackerRows([article])[0]
  const key = poKeyOf(article)
  row.taskEta = poEtasByKey.get(key)?.[0]?.eta ?? null
  return TRACKER_COLUMNS.every(c => {
    if (c.id === 'po') return true
    const f = filters[c.id]
    const value = columnValue(row, c.id)
    if (f.search && !value.toLowerCase().includes(f.search.toLowerCase())) return false
    if (f.selected && !f.selected.includes(value)) return false
    return true
  })
}

export function scopedArticles(rows: PoTrackerRow[], filters: TrackerFilters, scope: FilterScope, poEtasByKey: Map<string, StageEta[]>): EngineArticle[] {
  if (scope === 'pos') return rows.flatMap(r => r.items)
  return rows.flatMap(r => r.items.filter(a => articleMatchesColumns(a, filters, poEtasByKey)))
}

/** Aggregate the tracker checks per PO (buyer + PO). Worst state wins. */
export function poTrackerRows(articles: EngineArticle[], today = localDay(), poEtasByKey = new Map<string, StageEta[]>()): PoTrackerRow[] {
  const out: PoTrackerRow[] = []
  for (const [key, items] of groupByPo(articles)) {
    const eta = exFactoryEta(items, today)
    const alerts = flattenAlerts(items)
    const check = (name: 'wh' | 'fabric' | 'cutting' | 'stitching' | 'packing') =>
      worstState(items.map(a => normaliseState(a.tracker?.checks?.[name]?.state)))
    const checks = { wh: check('wh'), fabric: check('fabric'), cutting: check('cutting'), stitching: check('stitching'), packing: check('packing') }
    const state = worstState([...items.map(a => focusState(a, 'all')), ...Object.values(checks), eta.ex])
    let ppAgeDays: number | null = null
    let ordered = 0, packed = 0
    let plan_match: 'matched' | 'ambiguous' | 'missing' | null = null
    let plan_start: string | null = null
    let plan_end: string | null = null
    for (const a of items) {
      ordered += a.ordered ?? 0
      packed += a.packed ?? 0
      const pp = a.tracker?.ageing?.pp_days ?? a.ageing?.days
      if (pp != null && (ppAgeDays == null || pp > ppAgeDays)) ppAgeDays = pp
      if (a.plan_match) {
        if (!plan_match || plan_match === 'missing') plan_match = a.plan_match
        else if (plan_match === 'matched' && a.plan_match === 'ambiguous') plan_match = 'ambiguous'
      }
      if (a.plan_start && (!plan_start || a.plan_start < plan_start)) plan_start = a.plan_start
      if (a.plan_end && (!plan_end || a.plan_end > plan_end)) plan_end = a.plan_end
    }
    out.push({
      key, items, po: cellText(items[0].po) || 'No PO', buyer: cellText(items[0].buyer) || '-',
      articles: items.length, ordered, packed, ppAgeDays, state, ...checks, ...eta, exOverdue: eta.ex === 'breach',
      plan_match, plan_start, plan_end, taskEta: poEtasByKey.get(key)?.[0]?.eta ?? null,
      alerts, breach: alerts.filter(a => a.severity === 'breach').length, watch: alerts.filter(a => a.severity === 'watch').length,
    })
  }
  out.sort((a, b) => STATE_RANK[b.state] - STATE_RANK[a.state] || a.po.localeCompare(b.po, undefined, { numeric: true }))
  return out
}

export const TRACKER_CSV_HEADERS = [
  'Buyer', 'PO', 'Article', 'Design no', 'State', 'PP', 'EX', 'Days to EX', 'PP age',
  'Ordered', 'WH qty', 'Fabric', 'Cutting', 'Sewing', 'Packed', 'Packing target', 'Shipped', 'Alerts',
  'EX status', 'PO ETA (ex-factory)', 'PO days to EX', 'PO EX status', 'Plan match', 'Plan start', 'Plan end',
]

/** One CSV row per article with the five tracker checks. */
export function trackerCsvRows(articles: EngineArticle[], today = localDay()): string[][] {
  const etas = new Map<string, ExEta>()
  for (const [key, items] of groupByPo(articles)) etas.set(key, exFactoryEta(items, today))
  return articles.map((a) => {
    const t = a.tracker
    const eta = exFactoryEta([a], today)
    const po = etas.get(poKeyOf(a))!
    return [
      cellText(a.buyer), cellText(a.po), cellText(a.article) || a.id, cellText(a.design_no),
      STATE_TONE[normaliseState(t?.state)].label,
      a.pp ?? '', exDateOf(a) ?? '', eta.exDays == null ? '' : String(-eta.exDays),
      String(t?.ageing?.pp_days ?? a.ageing?.days ?? ''),
      String(a.ordered ?? ''), String(a.wh_qty ?? ''), t?.checks?.fabric?.status ?? '',
      t?.checks?.cutting?.label ?? '', t?.checks?.stitching?.label ?? '',
      String(a.packed ?? ''), String(a.packed_target ?? ''), String(a.shipped ?? ''),
      (t?.alerts ?? []).map((al) => al.label).join('; '),
      eta.exLabel, po.exDate ?? '', po.exDays == null ? '' : String(-po.exDays), po.exLabel,
      a.plan_match ?? '', a.plan_start ?? '', a.plan_end ?? '',
    ]
  })
}

export function poAlertKey(row: { buyer: string; po: string }): string {
  return poKeyOf({ buyer: row.buyer, po: row.po })
}


export type StageEta = {
  department: string
  eta: string | null
  status: 'draft' | 'released' | string
  assignee: string | null
}

const DEPT_ORDER = ['cutting', 'sewing', 'checking', 'trims', 'packing', 'warehouse']

function sortStages(list: StageEta[]): StageEta[] {
  return list.sort((a, b) => {
    const ai = DEPT_ORDER.indexOf(a.department)
    const bi = DEPT_ORDER.indexOf(b.department)
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi) || a.department.localeCompare(b.department)
  })
}

/** Task ETAs per article: one row per department (earliest ETA wins). */
export function articleEtas(tasks: Assignment[]): Map<string, StageEta[]> {
  const map = new Map<string, Map<string, StageEta>>()
  for (const t of tasks) {
    let byDept = map.get(t.article_id)
    if (!byDept) { byDept = new Map(); map.set(t.article_id, byDept) }
    const prev = byDept.get(t.department)
    const eta = t.eta ?? null
    if (!prev) {
      byDept.set(t.department, { department: t.department, eta, status: t.status, assignee: t.assignee_name ?? null })
      continue
    }
    if (eta && (!prev.eta || eta < prev.eta)) prev.eta = eta
    if (t.status === 'released') prev.status = t.status
    if (t.assignee_name) prev.assignee = t.assignee_name
  }
  const out = new Map<string, StageEta[]>()
  for (const [id, byDept] of map) out.set(id, sortStages([...byDept.values()]))
  return out
}

/** Task ETAs per PO: one row per department across all articles in the PO (earliest ETA wins). */
export function poEtas(articles: EngineArticle[], tasks: Assignment[]): Map<string, StageEta[]> {
  const perArticle = articleEtas(tasks)
  const byArticle = new Map(articles.map((a) => [a.id, a]))
  const map = new Map<string, Map<string, StageEta>>()
  for (const [articleId, stages] of perArticle) {
    const a = byArticle.get(articleId)
    if (!a) continue
    const key = poKeyOf(a)
    let byDept = map.get(key)
    if (!byDept) { byDept = new Map(); map.set(key, byDept) }
    for (const st of stages) {
      const prev = byDept.get(st.department)
      if (!prev) { byDept.set(st.department, { ...st }); continue }
      if (st.eta && (!prev.eta || st.eta < prev.eta)) prev.eta = st.eta
      if (st.status === 'released') prev.status = st.status
      if (st.assignee) prev.assignee = st.assignee
    }
  }
  const out = new Map<string, StageEta[]>()
  for (const [key, byDept] of map) out.set(key, sortStages([...byDept.values()]))
  return out
}

/** Today's date in Asia/Kolkata as YYYY-MM-DD. */
export function istToday(): string {
  return localDay()
}

/** ETA cell tone: late = red, today = amber, future = neutral, none = grey. */
export function etaTone(eta: string | null, today = istToday()): TrackerState {
  if (!eta) return 'unknown'
  if (eta < today) return 'breach'
  if (eta === today) return 'watch'
  return 'ok'
}

export function shortEta(eta: string | null): string {
  if (!eta) return 'No ETA'
  return new Date(`${eta.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

export function displayRowsForWeek(rows: PoTrackerRow[], weekWise: boolean): Array<{ kind: 'week'; key: string; label: string; rows: PoTrackerRow[] } | { kind: 'row'; row: PoTrackerRow }> {
  if (!weekWise) return rows.map(row => ({ kind: 'row' as const, row }))
  const byWeek = new Map<string, PoTrackerRow[]>()
  for (const row of rows) {
    const ex = row.exDate || row.items.map(a => exDateOf(a)).find(Boolean) || null
    const key = ex ? mondayOf(ex.slice(0, 10)) : 'none'
    const list = byWeek.get(key) || []
    list.push(row)
    byWeek.set(key, list)
  }
  const out: Array<{ kind: 'week'; key: string; label: string; rows: PoTrackerRow[] } | { kind: 'row'; row: PoTrackerRow }> = []
  for (const key of [...byWeek.keys()].sort((a,b) => a === 'none' ? 1 : b === 'none' ? -1 : a.localeCompare(b))) {
    const group = byWeek.get(key)!
    const label = key === 'none' ? 'No date' : `${weekLabel(key)} (${group.reduce((s,r)=>s+r.ordered,0).toLocaleString()} ordered)`
    out.push({ kind: 'week', key, label, rows: group })
    for (const row of group) out.push({ kind: 'row', row })
  }
  return out
}

