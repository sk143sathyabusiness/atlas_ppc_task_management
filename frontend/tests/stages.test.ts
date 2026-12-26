import { describe, expect, it } from 'vitest'
import { stageStatus, stageSummary } from '../src/production/stages'

describe('stage status', () => {
  it('classifies status by qty vs target/ordered', () => {
    expect(stageStatus(0, 100, 100)).toBe('not_started')
    expect(stageStatus(null, 100, 100)).toBe('not_started')
    expect(stageStatus(40, 100, 100)).toBe('in_progress')
    expect(stageStatus(100, 100, 100)).toBe('complete')
    expect(stageStatus(120, 100, 100)).toBe('complete')
  })

  it('falls back to ordered then marks in_progress when no denominator', () => {
    expect(stageStatus(40, null, 100)).toBe('in_progress')
    expect(stageStatus(100, null, 100)).toBe('complete')
    expect(stageStatus(10, null, null)).toBe('in_progress')
  })

  it('summarizes per stage', () => {
    const rows = [
      { cutting: 0, cutting_target: 100, sewing: 10, sewing_target: 100, checking: 100, checking_target: 100 },
      { cutting: 50, cutting_target: 100, sewing: 100, sewing_target: 100, checking: null, checking_target: 100 },
    ] as any
    expect(stageSummary(rows).cutting).toEqual({ not_started: 1, in_progress: 1, complete: 0 })
    expect(stageSummary(rows).sewing).toEqual({ not_started: 0, in_progress: 1, complete: 1 })
    expect(stageSummary(rows).checking).toEqual({ not_started: 1, in_progress: 0, complete: 1 })
  })
})
