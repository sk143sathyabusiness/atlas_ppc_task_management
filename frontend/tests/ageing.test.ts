import { describe, expect, it } from 'vitest'
import { ageBucket, ageingFromArticle, isExFactoryOverdue } from '../src/production/ageing'

describe('ageBucket', () => {
  it('classifies boundaries', () => {
    expect(ageBucket(0)).toBe('0-7')
    expect(ageBucket(7)).toBe('0-7')
    expect(ageBucket(8)).toBe('8-14')
    expect(ageBucket(15)).toBe('15-30')
    expect(ageBucket(31)).toBe('31+')
    expect(ageBucket(null)).toBe('missing_pp')
  })
})

describe('ageingFromArticle', () => {
  it('reads backend ageing and computes ex overdue', () => {
    const a = ageingFromArticle({ pp: '2026-12-20', ex_factory: '2026-12-24', shipped: 0, ordered: 100, ageing: { days: 5, bucket: '0-7', ex_days: 1, ex_overdue: true, shipped: false } } as any, '2026-12-25')
    expect(a.days).toBe(5)
    expect(a.bucket).toBe('0-7')
    expect(a.exOverdue).toBe(true)
  })
  it('falls back when backend ageing missing', () => {
    const a = ageingFromArticle({ pp: '2026-12-20', ex_factory: '2026-12-24', shipped: 0, ordered: 100 } as any, '2026-12-25')
    expect(a.days).toBe(5)
    expect(a.bucket).toBe('0-7')
    expect(isExFactoryOverdue(a)).toBe(true)
  })
})
