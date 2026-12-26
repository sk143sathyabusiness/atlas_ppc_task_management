import type { EngineArticle } from './engineClient'
import { localDay } from './model'
import { ageBucket, ageingFromArticle, type AgeBucket } from './ageing'

export type MonthWeekBasis = 'pp' | 'ex'
export type TrimTone = 'covered' | 'partial' | 'missing' | 'unknown'

export type PoBucket = {
  key: string
  po: string
  buyer: string
  articles: number
  ordered: number
  packed: number
  shipped: number
  /** Oldest PP age in days, or null when no PP date is known. */
  ppAgeDays: number | null
  ppBucket: AgeBucket
  /** Days past ex-factory. Null when not overdue. */
  exOverdueDays: number | null
  /** Days since ex-factory (negative means still ahead). Null when no date. */
  exDays: number | null
  /** Worst trims coverage tone in this PO. */
  trims: TrimTone
}

export type WeekBucket = {
  /** Monday date of the week, or null when the article has no date. */
  key: string | null
  start: string | null
  end: string | null
  label: string
  articles: number
  ordered: number
  packed: number
  shipped: number
  current: boolean
}

export type MonthBucket = {
  /** Month of the week's Monday, or null when the article has no date. */
  key: string | null
  label: string
  articles: number
  ordered: number
  packed: number
  shipped: number
  current: boolean
  weeks: WeekBucket[]
  pos: PoBucket[]
}

const trimRank: Record<TrimTone, number> = { covered: 0, unknown: 1, partial: 2, missing: 3 }

export function trimToneOf(article: EngineArticle): TrimTone {
  const status = article.coverage?.status
  if (!status) return 'unknown'
  if (status === 'covered' || status === 'over') return 'covered'
  if (status === 'partial') return 'partial'
  return 'missing'
}

/** Buyer + PO key for grouping and filtering. */
export function poKeyOf(article: Pick<EngineArticle, 'buyer' | 'po'>): string {
  const norm = (v: string | null | undefined) => String(v ?? '').trim().toUpperCase()
  return `${norm(article.buyer)}|${norm(article.po)}`
}

/** Monday of a YYYY-MM-DD date. Null for a missing or bad date. */
export function mondayOf(date: string | null | undefined): string | null {
  if (!date) return null
  const d = new Date(`${date.slice(0, 10)}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return null
  const offset = (d.getUTCDay() + 6) % 7 // Monday = 0
  d.setUTCDate(d.getUTCDate() - offset)
  return d.toISOString().slice(0, 10)
}

function plusDays(key: string, days: number): string {
  const d = new Date(`${key}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function monthLabel(key: string): string {
  const d = new Date(`${key}-01T00:00:00Z`)
  return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

export function weekLabel(start: string): string {
  const a = new Date(`${start}T00:00:00Z`)
  const b = new Date(`${plusDays(start, 6)}T00:00:00Z`)
  const opts: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short', timeZone: 'UTC' }
  return `${a.toLocaleDateString('en-IN', opts)} – ${b.toLocaleDateString('en-IN', opts)}`
}

/** Monday week start for an article, by the chosen date. */
export function articleWeekStart(article: EngineArticle, basis: MonthWeekBasis): string | null {
  return mondayOf(basis === 'pp' ? article.pp : article.ex)
}

export function currentWeekStart(today = localDay()): string {
  return mondayOf(today) as string
}

/**
 * Group articles by month of the week's Monday, then by Monday–Sunday week.
 * Weeks sort first to last, months first to last. Articles without a date go last.
 */
export function monthWeekGroups(articles: EngineArticle[], basis: MonthWeekBasis, today = localDay()): MonthBucket[] {
  const thisWeek = mondayOf(today)
  const thisMonth = thisWeek?.slice(0, 7) ?? null

  type Acc = { articles: number; ordered: number; packed: number; shipped: number }
  const empty = (): Acc => ({ articles: 0, ordered: 0, packed: 0, shipped: 0 })
  const add = (acc: Acc, a: EngineArticle) => {
    acc.articles += 1
    acc.ordered += a.ordered ?? 0
    acc.packed += a.packed ?? 0
    acc.shipped += a.shipped ?? 0
  }

  type PoAcc = Acc & {
    po: string
    buyer: string
    ppAgeDays: number | null
    exOverdueDays: number | null
    exDays: number | null
    trims: TrimTone
  }
  const months = new Map<string, { acc: Acc; weeks: Map<string, Acc>; pos: Map<string, PoAcc> }>()
  for (const a of articles) {
    const start = articleWeekStart(a, basis)
    const monthKey = start ? start.slice(0, 7) : 'none'
    const weekKey = start ?? 'none'
    let month = months.get(monthKey)
    if (!month) {
      month = { acc: empty(), weeks: new Map(), pos: new Map() }
      months.set(monthKey, month)
    }
    add(month.acc, a)
    let week = month.weeks.get(weekKey)
    if (!week) {
      week = empty()
      month.weeks.set(weekKey, week)
    }
    add(week, a)

    const key = poKeyOf(a)
    let row = month.pos.get(key)
    if (!row) {
      row = { ...empty(), po: a.po?.trim() || 'No PO', buyer: a.buyer?.trim() || '—', ppAgeDays: null, exOverdueDays: null, exDays: null, trims: 'covered' }
      month.pos.set(key, row)
    }
    add(row, a)
    if (a.buyer?.trim() && row.buyer !== a.buyer.trim()) {
      const names = new Set(row.buyer.split(', ').concat(a.buyer.trim()))
      row.buyer = [...names].join(', ')
    }
    const age = ageingFromArticle(a)
    if (age.days != null && (row.ppAgeDays == null || age.days > row.ppAgeDays)) row.ppAgeDays = age.days
    if (age.exDays != null && (row.exDays == null || age.exDays < row.exDays)) row.exDays = age.exDays
    if (age.exOverdue && age.exDays != null && (row.exOverdueDays == null || age.exDays > row.exOverdueDays)) row.exOverdueDays = age.exDays
    const tone = trimToneOf(a)
    if (trimRank[tone] > trimRank[row.trims]) row.trims = tone
  }

  const byKey = (a: string, b: string) => (a === 'none' ? 1 : b === 'none' ? -1 : a.localeCompare(b))
  return [...months.entries()].sort(([a], [b]) => byKey(a, b)).map(([mKey, m]) => {
    const key = mKey === 'none' ? null : mKey
    return {
      key,
      label: key ? monthLabel(key) : 'No date',
      ...m.acc,
      current: key !== null && key === thisMonth,
      weeks: [...m.weeks.entries()].sort(([a], [b]) => byKey(a, b)).map(([wKey, w]) => {
        const start = wKey === 'none' ? null : wKey
        return {
          key: start,
          start,
          end: start ? plusDays(start, 6) : null,
          label: start ? weekLabel(start) : 'No date',
          ...w,
          current: start !== null && start === thisWeek,
        }
      }),
      pos: [...m.pos.entries()].sort(([, a], [, b]) => a.po.localeCompare(b.po, undefined, { numeric: true }) || a.buyer.localeCompare(b.buyer)).map(([key, p]) => ({
        key,
        po: p.po,
        buyer: p.buyer,
        articles: p.articles,
        ordered: p.ordered,
        packed: p.packed,
        shipped: p.shipped,
        ppAgeDays: p.ppAgeDays,
        ppBucket: ageBucket(p.ppAgeDays),
        exOverdueDays: p.exOverdueDays,
        exDays: p.exDays,
        trims: p.trims,
      })),
    }
  })
}
