export type SourceRole = 'meeting' | 'bom' | 'master' | 'plan' | 'history'

export type LiveState = 'live' | 'reconnecting'

export interface LiveSnapshot {
  state: LiveState
  staleUpstream: boolean
  staleSources: SourceRole[]
  backoffMs: number | null
  retryCount: number
  intervalMs: number
  paused: boolean
}

export type LiveEvent =
  | { type: 'tick'; statuses: Record<SourceRole, { last_synced: string | null; last_error?: string | null; has_document?: boolean }>; version: string[] | null; prevVersion: string[] | null; now: number }
  | { type: 'fail'; now: number }
  | { type: 'succeed'; now: number }
  | { type: 'manual_refresh' }
  | { type: 'visibility'; hidden: boolean }
  | { type: 'interval'; intervalMs: number }

export const STALE_AFTER_MS = 15 * 60_000
export const BASE_INTERVAL_MS = 60_000
export const MAX_BACKOFF_MS = 300_000
export const BACKOFF_BASE_MS = 5_000

const STORAGE_KEY = 'atlas.live.intervalMs'

export function loadIntervalMs(): number {
  try {
    const v = Number(localStorage.getItem(STORAGE_KEY))
    if (v === 15000 || v === 60000 || v === 300000) return v
  } catch {}
  return BASE_INTERVAL_MS
}

export function saveIntervalMs(ms: number): void {
  try { localStorage.setItem(STORAGE_KEY, String(ms)) } catch {}
}


export function nextBackoff(retryCount: number): number {
  const n = Math.max(0, retryCount)
  return Math.min(MAX_BACKOFF_MS, BACKOFF_BASE_MS * Math.pow(2, n))
}

export function initialLiveSnapshot(intervalMs = BASE_INTERVAL_MS): LiveSnapshot {
  return { state: 'live', staleUpstream: false, staleSources: [], backoffMs: null, retryCount: 0, intervalMs, paused: false }
}

function staleSourcesFrom(statuses: Record<SourceRole, { last_synced: string | null; last_error?: string | null; has_document?: boolean }>, now: number): SourceRole[] {
  const roles: SourceRole[] = ['meeting', 'bom', 'master', 'plan']
  const out: SourceRole[] = []
  for (const role of roles) {
    const s = statuses[role]
    if (!s?.has_document || !s.last_synced) continue
    const t = Date.parse(s.last_synced)
    if (Number.isFinite(t) && now - t > STALE_AFTER_MS) out.push(role)
  }
  return out
}

function versionsDiffer(a: string[] | null, b: string[] | null): boolean {
  if (!a || !b) return false
  if (a.length !== b.length) return true
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return true
  return false
}

export function reduceLive(prev: LiveSnapshot, event: LiveEvent): LiveSnapshot {
  switch (event.type) {
    case 'visibility':
      return { ...prev, paused: event.hidden }
    case 'interval':
      return { ...prev, intervalMs: event.intervalMs }
    case 'manual_refresh':
      return { ...prev, staleUpstream: false, staleSources: [], retryCount: 0, backoffMs: null, state: 'live' }
    case 'fail': {
      const retryCount = prev.retryCount + 1
      return { ...prev, state: 'reconnecting', retryCount, backoffMs: nextBackoff(retryCount - 1) }
    }
    case 'succeed':
      return { ...prev, state: 'live', retryCount: 0, backoffMs: null }
    case 'tick': {
      const staleSources = staleSourcesFrom(event.statuses, event.now)
      const staleUpstream = prev.staleUpstream || versionsDiffer(event.prevVersion, event.version)
      return { ...prev, staleSources, staleUpstream }
    }
  }
}
