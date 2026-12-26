import type { EngineArticle } from './engineClient'

export type AgeBucket = '0-7' | '8-14' | '15-30' | '31+' | 'missing_pp'
export type Ageing = { days: number | null; bucket: AgeBucket; exDays: number | null; exOverdue: boolean; shipped: boolean }

function parseIso(value?: string | null): Date | null {
  if (!value) return null
  const d = new Date(`${value}T00:00:00+05:30`)
  return Number.isNaN(d.getTime()) ? null : d
}

export function ageBucket(days: number | null | undefined): AgeBucket {
  if (days == null || !Number.isFinite(days)) return 'missing_pp'
  if (days <= 7) return '0-7'
  if (days <= 14) return '8-14'
  if (days <= 30) return '15-30'
  return '31+'
}

export function ageingFromArticle(a: EngineArticle, asOf?: string): Ageing {
  const backend = (a as any).ageing as { days?: number | null; bucket?: AgeBucket; ex_days?: number | null; ex_overdue?: boolean; shipped?: boolean } | undefined
  if (backend && backend.bucket) {
    return { days: backend.days ?? null, bucket: backend.bucket, exDays: backend.ex_days ?? null, exOverdue: !!backend.ex_overdue, shipped: !!backend.shipped }
  }
  const asOfDate = parseIso(asOf ?? new Date().toISOString().slice(0, 10)) ?? new Date()
  const pp = parseIso(a.pp)
  const ex = parseIso(a.ex_factory)
  const days = pp ? Math.floor((asOfDate.getTime() - pp.getTime()) / 86400000) : null
  const exDays = ex ? Math.floor((asOfDate.getTime() - ex.getTime()) / 86400000) : null
  const shipped = a.shipped != null && a.ordered != null && a.ordered > 0 && a.shipped >= a.ordered
  return { days, bucket: ageBucket(days), exDays, exOverdue: !!(ex && ex < asOfDate && !shipped), shipped }
}

export function isExFactoryOverdue(a: Ageing): boolean {
  return a.exOverdue
}
