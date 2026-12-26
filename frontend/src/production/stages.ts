export type StageName = 'cutting' | 'sewing' | 'checking'
export type StageStatus = 'not_started' | 'in_progress' | 'complete'

export interface StageState {
  qty: number | null
  target: number | null
  status: StageStatus
}

export interface ArticleLike {
  ordered?: number | null
  cutting?: number | null
  cutting_target?: number | null
  sewing?: number | null
  sewing_target?: number | null
  checking?: number | null
  checking_target?: number | null
  stages?: Record<StageName, StageState> | null
}

function n(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

export function stageStatus(qty: number | null | undefined, target: number | null | undefined, ordered: number | null | undefined): StageStatus {
  const q = n(qty)
  const t = n(target) ?? n(ordered)
  if (q === null || q === 0) return 'not_started'
  if (t === null) return 'in_progress'
  if (q >= t) return 'complete'
  return 'in_progress'
}

export function stageOf(article: ArticleLike, stage: StageName): StageState {
  const existing = article.stages?.[stage]
  if (existing) return existing
  const qty = n(article[stage])
  const target = n(article[`${stage}_target` as keyof ArticleLike] as number | null | undefined) ?? n(article.ordered)
  return { qty, target, status: stageStatus(qty, target, article.ordered) }
}

export function stageSummary(rows: ArticleLike[]): Record<StageName, Record<StageStatus, number>> {
  const out: Record<StageName, Record<StageStatus, number>> = {
    cutting: { not_started: 0, in_progress: 0, complete: 0 },
    sewing: { not_started: 0, in_progress: 0, complete: 0 },
    checking: { not_started: 0, in_progress: 0, complete: 0 },
  }
  for (const row of rows) {
    for (const stage of ['cutting', 'sewing', 'checking'] as const) {
      out[stage][stageOf(row, stage).status] += 1
    }
  }
  return out
}
