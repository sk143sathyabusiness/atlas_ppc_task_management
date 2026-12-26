import { describe, expect, it, vi } from 'vitest'

const upsert = vi.fn(async () => ({ error: null }))
vi.mock('../src/lib/supabase', () => ({
  supabase: { from: () => ({ upsert }) }
}))

import { notifyEvent, taskReleasedEventKey, ageingEventKey, packingShortEventKey } from '../src/production/notify'

describe('notifyEvent', () => {
  it('is log-only and returns disabled', async () => {
    const r = await notifyEvent('task_released', 'task_released:1', { assignment_id: '1' })
    expect(r.status).toBe('disabled')
    expect(upsert).toHaveBeenCalled()
  })

  it('builds stable event keys', () => {
    expect(taskReleasedEventKey('abc')).toBe('task_released:abc')
    expect(packingShortEventKey('a1')).toBe('packing_short:a1')
    expect(ageingEventKey('a1', new Date('2026-12-25T00:00:00Z'))).toMatch(/^ageing:a1:2026-W\d{2}$/)
  })
})
