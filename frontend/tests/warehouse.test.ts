import { describe, expect, it } from 'vitest'
import { discrepancy, discrepancySummary } from '../src/production/warehouse'

describe('warehouse discrepancy', () => {
  it('classifies missing/zero/shortfall/ok', () => {
    expect(discrepancy(null, 10)).toEqual({ kind: 'missing', shortfall_qty: 10 })
    expect(discrepancy(0, 10)).toEqual({ kind: 'zero', shortfall_qty: 10 })
    expect(discrepancy(5, 10)).toEqual({ kind: 'shortfall', shortfall_qty: 5 })
    expect(discrepancy(10, 10)).toEqual({ kind: 'ok', shortfall_qty: null })
    expect(discrepancy(12, 10)).toEqual({ kind: 'ok', shortfall_qty: null })
  })

  it('treats no packed as ok (not evaluated)', () => {
    expect(discrepancy(null, 0)).toEqual({ kind: 'ok', shortfall_qty: null })
    expect(discrepancy(null, null)).toEqual({ kind: 'ok', shortfall_qty: null })
    expect(discrepancy(5, 0)).toEqual({ kind: 'ok', shortfall_qty: null })
  })

  it('summarizes counts by kind', () => {
    const rows = [
      { discrepancy: { kind: 'missing', shortfall_qty: 1 } },
      { discrepancy: { kind: 'zero', shortfall_qty: 1 } },
      { discrepancy: { kind: 'shortfall', shortfall_qty: 1 } },
      { discrepancy: { kind: 'shortfall', shortfall_qty: 2 } },
      { discrepancy: { kind: 'ok', shortfall_qty: null } },
    ] as any
    expect(discrepancySummary(rows)).toEqual({ missing: 1, zero: 1, shortfall: 2, ok: 1 })
  })
})
