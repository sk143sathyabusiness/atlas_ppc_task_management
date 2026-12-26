import { describe, expect, it } from 'vitest'
import { coverageSummary } from '../src/production/coverage'

describe('coverageSummary', () => {
  it('counts statuses and unknown', () => {
    const rows = [
      { coverage: { status: 'missing', groups: [] } },
      { coverage: { status: 'partial', groups: [] } },
      { coverage: { status: 'covered', groups: [] } },
      { coverage: { status: 'over', groups: [] } },
      { coverage: null },
      {},
    ] as any
    expect(coverageSummary(rows)).toEqual({ missing: 1, partial: 1, covered: 1, over: 1, unknown: 2 })
  })
})
