import type { EngineArticle } from './engineClient'

export type PackingReadiness = 'not_started' | 'in_progress' | 'ready_to_pack' | 'packed' | 'short'

export function packingReadiness(a: EngineArticle): PackingReadiness {
  const packed = a.packed ?? 0
  const ordered = a.packed_target ?? a.ordered ?? null
  if (packed > 0 && ordered != null && packed >= ordered) return 'packed'
  const st = a.stages
  const allComplete = st?.cutting.status === 'complete' && st?.sewing.status === 'complete' && st?.checking.status === 'complete'
  if (packed <= 0) return allComplete ? 'ready_to_pack' : 'not_started'
  if (allComplete && ordered != null && packed < ordered) return 'short'
  return 'in_progress'
}

export function packingSummary(rows: EngineArticle[]): Record<PackingReadiness, number> {
  const out: Record<PackingReadiness, number> = { not_started: 0, in_progress: 0, ready_to_pack: 0, packed: 0, short: 0 }
  for (const r of rows) out[packingReadiness(r)] += 1
  return out
}
