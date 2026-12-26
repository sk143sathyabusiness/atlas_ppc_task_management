export type DiscrepancyKind = 'missing' | 'zero' | 'shortfall' | 'ok'

export interface Discrepancy {
  kind: DiscrepancyKind
  shortfall_qty: number | null
}

export interface ArticleLike {
  discrepancy?: Discrepancy | null
  wh_qty?: number | null
  packed?: number | null
}

export function discrepancy(whQty: number | null | undefined, packed: number | null | undefined): Discrepancy {
  const p = typeof packed === 'number' && Number.isFinite(packed) ? packed : null
  const w = typeof whQty === 'number' && Number.isFinite(whQty) ? whQty : null
  if (p === null || p <= 0) return { kind: 'ok', shortfall_qty: null }
  if (w === null) return { kind: 'missing', shortfall_qty: p }
  if (w === 0) return { kind: 'zero', shortfall_qty: p }
  if (w < p) return { kind: 'shortfall', shortfall_qty: p - w }
  return { kind: 'ok', shortfall_qty: null }
}

export function discrepancySummary(rows: ArticleLike[]): Record<DiscrepancyKind, number> {
  const out: Record<DiscrepancyKind, number> = { missing: 0, zero: 0, shortfall: 0, ok: 0 }
  for (const row of rows) {
    const kind = row.discrepancy?.kind ?? discrepancy(row.wh_qty ?? null, row.packed ?? null).kind
    out[kind] += 1
  }
  return out
}
