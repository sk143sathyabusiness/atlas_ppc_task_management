import { describe, expect, it } from 'vitest'
import { monthWeekGroups, mondayOf } from '../src/production/monthWeek'
import type { EngineArticle } from '../src/production/engineClient'

function article(pp: string | null, ex: string | null, ordered = 0, packed = 0, shipped = 0, extra: Partial<EngineArticle> = {}): EngineArticle {
  return { id: `${pp}-${ex}-${Math.random()}`, pp, ex, ordered, packed, shipped, ...extra } as EngineArticle
}

describe('monthWeekGroups', () => {
  it('uses Monday to Sunday weeks', () => {
    expect(mondayOf('2026-12-15')).toBe('2026-12-14') // Tuesday
    expect(mondayOf('2026-12-14')).toBe('2026-12-14') // Monday
    expect(mondayOf('2026-12-20')).toBe('2026-12-14') // Sunday
    expect(mondayOf(null)).toBeNull()
  })

  it('puts a week that crosses a month under the month of its Monday', () => {
    const groups = monthWeekGroups([article('2027-01-02', null, 100, 20, 10)], 'pp', '2026-12-26')
    expect(groups).toHaveLength(1)
    expect(groups[0].key).toBe('2026-12')
    expect(groups[0].weeks[0].start).toBe('2026-12-28')
    expect(groups[0].weeks[0].end).toBe('2027-01-03')
    expect(groups[0].weeks[0].articles).toBe(1)
    expect(groups[0].weeks[0].ordered).toBe(100)
    expect(groups[0].weeks[0].packed).toBe(20)
    expect(groups[0].weeks[0].shipped).toBe(10)
  })

  it('groups by PP date or Ex-factory date', () => {
    const rows = [article('2026-12-15', '2027-01-05', 50)]
    expect(monthWeekGroups(rows, 'pp', '2026-12-26')[0].key).toBe('2026-12')
    expect(monthWeekGroups(rows, 'ex', '2026-12-26')[0].key).toBe('2027-01')
  })

  it('marks the current month and current week from today', () => {
    const rows = [article('2026-12-22', null), article('2026-12-15', null), article('2027-02-02', null)]
    const groups = monthWeekGroups(rows, 'pp', '2026-12-26')
    expect(groups.map((g) => g.key)).toEqual(['2026-12', '2027-02'])
    const dec = groups[0]
    expect(dec.current).toBe(true)
    expect(dec.weeks.map((w) => w.start)).toEqual(['2026-12-14', '2026-12-21'])
    expect(dec.weeks[1].current).toBe(true)
    expect(dec.weeks[0].current).toBe(false)
    expect(dec.articles).toBe(2)
  })

  it('lists POs inside each month with PP and Ex-factory ageing and worst trims colour', () => {
    const today = '2026-12-26'
    const rows = [
      article('2026-12-08', '2026-12-20', 100, 40, 20, {
        buyer: 'BUYER A', po: 'PO-9',
        ageing: { days: 25, bucket: '15-30', ex_days: 6, ex_overdue: true, shipped: false },
        coverage: { status: 'partial', groups: [] },
      }),
      article('2026-12-15', '2026-12-30', 60, 10, 0, {
        buyer: 'BUYER A', po: 'PO-9',
        ageing: { days: 11, bucket: '8-14', ex_days: -4, ex_overdue: false, shipped: false },
        coverage: { status: 'missing', groups: [] },
      }),
      article('2026-12-10', '2026-12-28', 50, 50, 50, {
        buyer: 'BUYER B', po: 'PO-1',
        ageing: { days: 16, bucket: '15-30', ex_days: -2, ex_overdue: false, shipped: true },
        coverage: { status: 'covered', groups: [] },
      }),
    ]
    const month = monthWeekGroups(rows, 'pp', today)[0]
    expect(month.pos.map((p) => p.po)).toEqual(['PO-1', 'PO-9'])
    const p9 = month.pos[1]
    expect(p9.buyer).toBe('BUYER A')
    expect(p9.articles).toBe(2)
    expect(p9.ordered).toBe(160)
    expect(p9.packed).toBe(50)
    expect(p9.shipped).toBe(20)
    expect(p9.ppAgeDays).toBe(25)
    expect(p9.ppBucket).toBe('15-30')
    expect(p9.exOverdueDays).toBe(6)
    expect(p9.trims).toBe('missing')
    const p1 = month.pos[0]
    expect(p1.exOverdueDays).toBeNull()
    expect(p1.trims).toBe('covered')
  })

  it('maps trims coverage to colour tones', () => {
    const rows = [
      article('2026-12-07', null, 10, 0, 0, { po: 'A', buyer: 'B', coverage: { status: 'over', groups: [] } }),
      article('2026-12-07', null, 10, 0, 0, { po: 'B', buyer: 'B', coverage: null }),
      article('2026-12-07', null, 10, 0, 0, { po: 'C', buyer: 'B' }),
    ]
    const pos = monthWeekGroups(rows, 'pp', '2026-12-26')[0].pos
    expect(pos.map((p) => p.trims)).toEqual(['covered', 'unknown', 'unknown'])
  })

  it('keeps articles without a date in a final No date group', () => {
    const groups = monthWeekGroups([article(null, null, 10), article('2026-12-07', null)], 'pp', '2026-12-26')
    expect(groups.map((g) => g.key)).toEqual(['2026-12', null])
    expect(groups[1].label).toBe('No date')
    expect(groups[1].weeks[0].key).toBeNull()
    expect(groups[1].ordered).toBe(10)
  })
})
