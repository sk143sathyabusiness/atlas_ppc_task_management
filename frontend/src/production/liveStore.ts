import { fetchArticles, getStatuses, refreshSources, type ArticlesResponse, type SourceRole, type SourceStatus } from './engineClient'
import { initialLiveSnapshot, loadIntervalMs, reduceLive, saveIntervalMs, type LiveSnapshot } from './liveUpdate'

type Listener = () => void
type Payload = { snap: LiveSnapshot; data: ArticlesResponse | null; statuses: Record<SourceRole, SourceStatus> | null; error: string; loading: boolean }
const listeners = new Set<Listener>()
let snap: LiveSnapshot = initialLiveSnapshot(loadIntervalMs())
let data: ArticlesResponse | null = null
let statuses: Record<SourceRole, SourceStatus> | null = null
let error = ''
let loading = false
let timer: number | null = null
let prevVersion: string[] | null = null
let started = false
let generation = 0

let current: Payload = { snap, data, statuses, error, loading }
function emit() {
  current = { snap, data, statuses, error, loading }
  listeners.forEach((l) => l())
}
function clear() { if (timer != null) { window.clearTimeout(timer); timer = null } }

async function poll(manual = false) {
  const run = generation
  loading = true; emit()
  try {
    if (manual) await refreshSources().catch(() => undefined)
    if (run !== generation) return
    const [st, articles] = await Promise.all([getStatuses(), fetchArticles()])
    if (run !== generation) return
    const version = articles.version ?? null
    statuses = st; data = articles; error = ''
    snap = reduceLive(snap, { type: 'succeed', now: Date.now() })
    snap = reduceLive(snap, { type: 'tick', statuses: st, version, prevVersion, now: Date.now() })
    prevVersion = version
  } catch (e: unknown) {
    if (run !== generation) return
    error = e instanceof Error ? e.message : 'Failed to refresh'
    snap = reduceLive(snap, { type: 'fail', now: Date.now() })
  } finally {
    if (run === generation) {
      loading = false
      schedule()
      emit()
    }
  }
}

function schedule() {
  clear()
  if (!started || snap.paused) return
  const delay = snap.state === 'reconnecting' && snap.backoffMs ? snap.backoffMs : snap.intervalMs
  timer = window.setTimeout(() => { void poll(false) }, delay)
}

export function getLiveState(): Payload { return current }
function visibilityChanged() {
  snap = reduceLive(snap, { type: 'visibility', hidden: document.hidden })
  emit()
  schedule()
}
export function subscribeLive(listener: Listener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size) return
    clear()
    document.removeEventListener('visibilitychange', visibilityChanged)
    started = false
    generation++
    data = statuses = prevVersion = null
    loading = false
    error = ''
    snap = initialLiveSnapshot(loadIntervalMs())
    emit()
  }
}
export function ensureLiveStarted() {
  if (started) return
  started = true
  document.addEventListener('visibilitychange', visibilityChanged)
  if (document.hidden) visibilityChanged()
  else void poll(false)
}
export async function manualRefreshLive() { snap = reduceLive(snap, { type: 'manual_refresh' }); prevVersion = null; emit(); await poll(true) }
export function setLiveIntervalMs(intervalMs: number) { saveIntervalMs(intervalMs); snap = reduceLive(snap, { type: 'interval', intervalMs }); emit(); schedule() }
export async function refreshLiveNow() { await poll(false) }
