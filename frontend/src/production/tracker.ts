import type { EngineArticle, Tracker, TrackerState } from './engineClient'
import type { Assignment } from './tasks'
import { poKeyOf } from './monthWeek'

export type TrackerFocus = 'all' | 'wh' | 'cutting' | 'stitching' | 'packing' | 'ex'
export type TrackerFilter = 'all' | 'breach' | 'watch' | 'ok' | 'unknown'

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
export function focusState(article: EngineArticle, focus: TrackerFocus): TrackerState {
  const t = article.tracker
  if (!t) return 'unknown'
  if (focus === 'all') return normaliseState(t.state)
  if (focus === 'wh') return worstState([t.checks.wh.state, t.checks.fabric.state])
  return normaliseState(t.checks[focus].state)
}

export function matchesTrackerFilter(article: EngineArticle, focus: TrackerFocus, filter: TrackerFilter): boolean {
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
        po: a.po?.trim() || 'No PO',
        buyer: a.buyer?.trim() || '—',
        article: a.article?.trim() || a.id,
        designNo: a.design_no?.trim() || '',
        label: alert.label,
        severity: normaliseState(alert.severity),
        detail: alert.detail,
      })
    }
  }
  return out.sort((x, y) => STATE_RANK[y.severity] - STATE_RANK[x.severity] || x.po.localeCompare(y.po, undefined, { numeric: true }))
}

export type PoTrackerRow = {
  key: string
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
  ex: TrackerState
  ppAgeDays: number | null
  /** Ex-factory ETA date (earliest unshipped EX in this PO). */
  exDate: string | null
  exDays: number | null
  exOverdue: boolean
  breach: number
  watch: number
  alerts: FlatAlert[]
}

/** Aggregate the tracker checks per PO (buyer + PO). Worst state wins. */
export function poTrackerRows(articles: EngineArticle[]): PoTrackerRow[] {
  const map = new Map<string, { row: PoTrackerRow; states: TrackerState[][] }>()
  for (const a of articles) {
    const key = poKeyOf(a)
    let entry = map.get(key)
    if (!entry) {
      entry = {
        row: {
          key, po: a.po?.trim() || 'No PO', buyer: a.buyer?.trim() || '—', articles: 0, ordered: 0, packed: 0,
          state: 'ok', wh: 'ok', fabric: 'ok', cutting: 'ok', stitching: 'ok', packing: 'ok', ex: 'ok',
          ppAgeDays: null, exDate: null, exDays: null, exOverdue: false, breach: 0, watch: 0, alerts: [],
        },
        states: [[], [], [], [], [], [], []],
      }
      map.set(key, entry)
    }
    const { row, states } = entry
    row.articles += 1
    row.ordered += a.ordered ?? 0
    row.packed += a.packed ?? 0
    const t = a.tracker as Tracker | null | undefined
    if (!t) { states[0].push('unknown'); continue }
    states[0].push(t.state)
    states[1].push(t.checks.wh.state)
    states[2].push(t.checks.fabric.state)
    states[3].push(t.checks.cutting.state)
    states[4].push(t.checks.stitching.state)
    states[5].push(t.checks.packing.state)
    states[6].push(t.checks.ex.state)
    if (t.checks.ex.ex_overdue && t.checks.ex.ex_days != null && (row.exDays == null || t.checks.ex.ex_days > row.exDays)) {
      row.exDays = t.checks.ex.ex_days
      row.exOverdue = true
    }
    const exDate = (a.ex_factory ?? a.ex ?? '').slice(0, 10) || null
    if (exDate && !t.checks.ex.shipped && (row.exDate == null || exDate < row.exDate)) row.exDate = exDate
    const pp = t.ageing.pp_days
    if (pp != null && (row.ppAgeDays == null || pp > row.ppAgeDays)) row.ppAgeDays = pp
  }
  const out: PoTrackerRow[] = []
  for (const { row, states } of map.values()) {
    row.state = worstState(states[0])
    row.wh = worstState(states[1])
    row.fabric = worstState(states[2])
    row.cutting = worstState(states[3])
    row.stitching = worstState(states[4])
    row.packing = worstState(states[5])
    row.ex = worstState(states[6])
    out.push(row)
  }
  const alerts = flattenAlerts(articles)
  const byKey = new Map(out.map((r) => [r.key, r]))
  for (const alert of alerts) {
    const target = byKey.get(alert.poKey)
    if (!target) continue
    target.alerts.push(alert)
    if (alert.severity === 'breach') target.breach += 1
    else if (alert.severity === 'watch') target.watch += 1
  }
  out.sort((a, b) => STATE_RANK[b.state] - STATE_RANK[a.state] || a.po.localeCompare(b.po, undefined, { numeric: true }))
  return out
}

export const TRACKER_CSV_HEADERS = [
  'Buyer', 'PO', 'Article', 'Design no', 'State', 'PP', 'EX', 'Days to EX', 'PP age',
  'Ordered', 'WH qty', 'Fabric', 'Cutting', 'Sewing', 'Packed', 'Packing target', 'Shipped', 'Alerts',
]

/** One CSV row per article with the five tracker checks. */
export function trackerCsvRows(articles: EngineArticle[]): string[][] {
  return articles.map((a) => {
    const t = a.tracker
    return [
      a.buyer ?? '', a.po ?? '', a.article ?? a.id, a.design_no ?? '',
      t ? STATE_TONE[normaliseState(t.state)].label : '',
      a.pp ?? '', a.ex_factory ?? a.ex ?? '',
      t?.checks.ex.days_to_ex != null ? String(t.checks.ex.days_to_ex) : '',
      t?.ageing.pp_days != null ? String(t.ageing.pp_days) : '',
      String(a.ordered ?? ''), String(a.wh_qty ?? ''), t?.checks.fabric.status ?? '',
      t?.checks.cutting.label ?? '', t?.checks.stitching.label ?? '',
      String(a.packed ?? ''), String(a.packed_target ?? ''), String(a.shipped ?? ''),
      (t?.alerts ?? []).map((al) => al.label).join('; '),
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
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format()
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
