import { useEffect, useSyncExternalStore } from 'react'
import { ensureLiveStarted, getLiveState, manualRefreshLive, refreshLiveNow, setLiveIntervalMs, subscribeLive } from '../production/liveStore'

export type LiveUpdateResult = ReturnType<typeof useLiveUpdate>

export function useLiveUpdate(_opts?: { onData?: (data: { statuses: Record<string, unknown>; version: string[] | null; asOf: string | null }) => void; enabled?: boolean }) {
  const s = useSyncExternalStore(subscribeLive, getLiveState, getLiveState)
  useEffect(() => { ensureLiveStarted() }, [])
  // call optional callback when data changes
  useEffect(() => { if (_opts?.onData && s.statuses) _opts.onData({ statuses: s.statuses as any, version: s.data?.version ?? null, asOf: s.data?.as_of ?? null }) }, [s.data, s.statuses])
  return { ...s.snap, data: s.data, statuses: s.statuses, error: s.error, loading: s.loading, manualRefresh: manualRefreshLive, setIntervalMs: setLiveIntervalMs, refresh: refreshLiveNow, pollNow: refreshLiveNow }
}
