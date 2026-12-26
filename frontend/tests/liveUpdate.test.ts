import { describe, expect, it } from 'vitest'
import { getLiveState } from '../src/production/liveStore'
import { initialLiveSnapshot, nextBackoff, reduceLive, STALE_AFTER_MS } from '../src/production/liveUpdate'

const statuses = (last: string | null) => ({
  meeting: { last_synced: last, has_document: true },
  bom: { last_synced: last, has_document: true },
  master: { last_synced: last, has_document: true },
  plan: { last_synced: last, has_document: true },
}) as any

describe('liveUpdate', () => {
  it('returns a stable React snapshot between store notifications', () => {
    expect(getLiveState()).toBe(getLiveState())
  })
  it('initial state is live', () => {
    expect(initialLiveSnapshot().state).toBe('live')
    expect(initialLiveSnapshot().staleSources).toEqual([])
  })

  it('marks stale sources after threshold', () => {
    const now = Date.parse('2026-12-25T12:00:00Z')
    const old = new Date(now - STALE_AFTER_MS - 1).toISOString()
    const s = reduceLive(initialLiveSnapshot(), { type: 'tick', statuses: statuses(old), version: ['a'], prevVersion: ['a'], now })
    expect(s.staleSources.length).toBe(4)
  })

  it('detects upstream version change', () => {
    const now = Date.parse('2026-12-25T12:00:00Z')
    const fresh = new Date(now).toISOString()
    const s = reduceLive(initialLiveSnapshot(), { type: 'tick', statuses: statuses(fresh), version: ['b'], prevVersion: ['a'], now })
    expect(s.staleUpstream).toBe(true)
  })

  it('manual refresh clears upstream flag', () => {
    const now = Date.parse('2026-12-25T12:00:00Z')
    const fresh = new Date(now).toISOString()
    let s = reduceLive(initialLiveSnapshot(), { type: 'tick', statuses: statuses(fresh), version: ['b'], prevVersion: ['a'], now })
    s = reduceLive(s, { type: 'manual_refresh' })
    expect(s.staleUpstream).toBe(false)
  })

  it('backs off on failure and resets on success', () => {
    let s = initialLiveSnapshot()
    s = reduceLive(s, { type: 'fail', now: 1 })
    expect(s.state).toBe('reconnecting')
    expect(s.backoffMs).toBe(nextBackoff(0))
    s = reduceLive(s, { type: 'fail', now: 2 })
    expect(s.backoffMs).toBe(nextBackoff(1))
    s = reduceLive(s, { type: 'succeed', now: 3 })
    expect(s.state).toBe('live')
    expect(s.retryCount).toBe(0)
  })

  it('pauses on hidden', () => {
    const s = reduceLive(initialLiveSnapshot(), { type: 'visibility', hidden: true })
    expect(s.paused).toBe(true)
  })
})
