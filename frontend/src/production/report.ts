import type { EngineArticle } from './engineClient'
import type { Assignment } from './tasks'
import { ageingFromArticle, type AgeBucket } from './ageing'
import { packingReadiness, type PackingReadiness } from './packing'

export type TaskLike = { status?: string | null }

export type Report = {
  articles: { total: number; packed: number; shipped: number; missing_pp: number }
  warehouse: { ok: number; missing: number; zero: number; shortfall: number }
  stages: { cutting: number; sewing: number; checking: number }
  trims: { bom_missing: number; bom_ambiguous: number; master_missing: number }
  packing: Record<PackingReadiness, number>
  ageing: Record<AgeBucket, number>
  tasks: { draft: number; released: number }
}

export function buildReport(articles: EngineArticle[], tasks: TaskLike[]): Report {
  const packing: Record<PackingReadiness, number> = { not_started: 0, in_progress: 0, ready_to_pack: 0, packed: 0, short: 0 }
  const ageing: Record<AgeBucket, number> = { '0-7': 0, '8-14': 0, '15-30': 0, '31+': 0, missing_pp: 0 }
  const out: Report = {
    articles: { total: articles.length, packed: 0, shipped: 0, missing_pp: 0 },
    warehouse: { ok: 0, missing: 0, zero: 0, shortfall: 0 },
    stages: { cutting: 0, sewing: 0, checking: 0 },
    trims: { bom_missing: 0, bom_ambiguous: 0, master_missing: 0 },
    packing,
    ageing,
    tasks: { draft: 0, released: 0 },
  }
  for (const a of articles) {
    if ((a.packed ?? 0) > 0) out.articles.packed += 1
    if ((a.shipped ?? 0) > 0) out.articles.shipped += 1
    const disc = a.discrepancy?.kind ?? 'ok'
    if (disc in out.warehouse) out.warehouse[disc] += 1
    for (const stage of ['cutting','sewing','checking'] as const) {
      if ((a[stage] ?? a.stages?.[stage]?.qty ?? 0) > 0) out.stages[stage] += 1
    }
    if (a.bom_match === 'missing') out.trims.bom_missing += 1
    if (a.bom_match === 'ambiguous') out.trims.bom_ambiguous += 1
    if (a.master_match === 'missing') out.trims.master_missing += 1
    out.packing[packingReadiness(a)] += 1
    const ag = ageingFromArticle(a)
    out.ageing[ag.bucket] += 1
    if (ag.bucket === 'missing_pp') out.articles.missing_pp += 1
  }
  for (const t of tasks) {
    if (t.status === 'draft') out.tasks.draft += 1
    if (t.status === 'released') out.tasks.released += 1
  }
  return out
}

function neutralize(v: unknown): string {
  const s = v == null ? '' : String(v)
  if (/^[=+\-@]/.test(s)) return `'${s}`
  return s
}

export function toCsv(rows: Record<string, unknown>[], columns: string[]): string {
  const esc = (v: unknown) => {
    const s = neutralize(v)
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
    return s
  }
  const head = columns.join(',')
  const body = rows.map((r) => columns.map((c) => esc(r[c])).join(','))
  return [head, ...body].join('\n')
}

type ReportTask = Pick<Assignment,'article_id'|'department'|'status'|'eta'|'assignee_name'>

export function reportRows(articles: EngineArticle[], tasks: ReportTask[] = []): Record<string, unknown>[] {
  const assignments = new Map<string, string[]>()
  for (const t of tasks) {
    const values = assignments.get(t.article_id) ?? []
    values.push(`${t.department}: ${t.status}, ${t.assignee_name || 'Unassigned'}, ETA ${t.eta || 'not set'}`)
    assignments.set(t.article_id, values)
  }
  return articles.map((a) => {
    const age = ageingFromArticle(a)
    return {
      id: a.id, buyer: a.buyer, po: a.po, design: a.design, article: a.article, ordered: a.ordered,
      cutting: a.cutting ?? a.stages?.cutting.qty, sewing: a.sewing ?? a.stages?.sewing.qty, checking: a.checking ?? a.stages?.checking.qty,
      tasks: assignments.get(a.id)?.join(' | '), trims_coverage:a.coverage?.status,
      wh_qty: a.wh_qty, issued: a.issued, packed: a.packed, goods_ready: a.goods_ready, shipped: a.shipped,
      discrepancy: a.discrepancy?.kind ?? '', bom_match: a.bom_match, master_match: a.master_match,
      packing_readiness: packingReadiness(a), age_days: age.days, age_bucket: age.bucket, ex_factory: a.ex_factory ?? '', ex_overdue: age.exOverdue,
    }
  })
}

export const REPORT_COLUMNS = ['id','buyer','po','design','article','ordered','cutting','sewing','checking','wh_qty','issued','packed','goods_ready','shipped','discrepancy','bom_match','master_match','packing_readiness','age_days','age_bucket','ex_factory','ex_overdue','trims_coverage','tasks']
