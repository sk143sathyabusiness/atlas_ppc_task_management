import { fetchArticles, fetchStatus, getStatuses, refreshSources, runRefresh, type ArticlesResponse, type SourceRole, type SourceStatus, type TrimsStatus } from './engineClient'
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
let activeRefresh: { manual: boolean; queued: boolean; done: Promise<void> } | null = null
let refreshError = ''
let pendingSnapshot: TrimsStatus | undefined
const coreRoles = ['meeting', 'bom', 'master', 'plan'] as const

let current: Payload = { snap, data, statuses, error, loading }
function emit() {
  current = { snap, data, statuses, error, loading }
  listeners.forEach((l) => l())
}
function clear() { if (timer != null) { window.clearTimeout(timer); timer = null } }

async function rebuild(run: number): Promise<TrimsStatus | undefined> {
  await runRefresh()
  // The engine runs on the event loop before the next status request. It can
  // reuse today's snapshot, so a version change isn't a completion signal.
  for (let attempt = 0; run === generation; attempt++) {
    const status = await fetchStatus()
    if (run !== generation) return
    if (status.error) throw new Error(`Engine refresh failed: ${status.error}`)
    if (status.data_available && status.version && status.as_of) return status
    if (attempt >= 30) throw new Error('Engine refresh timed out. Check the source files and try again.')
    await new Promise(resolve => window.setTimeout(resolve, 1000))
  }
}

async function poll(mode: 'passive' | 'manual' | 'change', previous?: Promise<void>) {
  const run = ++generation
  let rebuilding = mode !== 'passive'
  clear()
  if (rebuilding) {
    snap = reduceLive(snap, { type: 'manual_refresh' })
    data = null
    pendingSnapshot = undefined
    prevVersion = null
    error = refreshError = ''
  }
  loading = true; emit()
  try {
    let st: Record<SourceRole, SourceStatus>
    let articles: ArticlesResponse
    if (mode === 'passive') {
      [st, articles] = await Promise.all([getStatuses(), fetchArticles()])
    } else {
      if (previous) {
        await previous
        if (run !== generation) return
        if (activeRefresh) activeRefresh.queued = false
      }
      st = await (mode === 'manual' ? refreshSources() : getStatuses())
      if (run !== generation) return
      statuses = st
      const failed = coreRoles.find(role => st[role]?.last_error)
      if (failed) throw new Error(`Could not sync ${failed}: ${st[failed].last_error}`)
      const missing = coreRoles.filter(role => !st[role]?.has_document)
      if (missing.length) {
        throw new Error(mode === 'manual'
          ? `Upload or link the missing sources: ${missing.join(', ')}.`
          : `Uploaded. Engine needs all 4 sources before refresh: missing ${missing.join(', ')}.`)
      }
      const snapshot = await rebuild(run)
      if (run !== generation) return
      pendingSnapshot = snapshot
      rebuilding = false
      articles = await fetchArticles()
    }
    if (run !== generation) return
    statuses = st
    if (refreshError) throw new Error(refreshError)
    // A retry after a failed read must still match the rebuild, even on the same day.
    if (pendingSnapshot && (pendingSnapshot.as_of !== articles.as_of || JSON.stringify(pendingSnapshot.version) !== JSON.stringify(articles.version))) {
      throw new Error('The article snapshot changed during refresh. Please try again.')
    }
    pendingSnapshot = undefined
    const version = articles.version ?? null
    data = articles; error = ''
    snap = reduceLive(snap, { type: 'succeed', now: Date.now() })
    snap = reduceLive(snap, { type: 'tick', statuses: st, version, prevVersion, now: Date.now() })
    prevVersion = version
  } catch (e: unknown) {
    if (run !== generation) return
    error = e instanceof Error ? e.message : 'Failed to refresh'
    if (rebuilding) refreshError = error
    snap = reduceLive(snap, { type: 'fail', now: Date.now() })
  } finally {
    if (run === generation) {
      activeRefresh = null
      loading = false
      schedule()
      emit()
    }
  }
}

function refresh(manual: boolean) {
  // Join repeated clicks and uploads that a queued request will already see.
  // Once it starts reading sources, a new upload needs a subsequent rebuild.
  if (activeRefresh && (manual ? activeRefresh.manual : activeRefresh.queued)) return activeRefresh.done
  const previous = activeRefresh?.done
  const done = poll(manual ? 'manual' : 'change', previous)
  activeRefresh = { manual, queued: !!previous, done }
  return done
}

function schedule() {
  clear()
  if (!started || snap.paused || loading) return
  const delay = snap.state === 'reconnecting' && snap.backoffMs ? snap.backoffMs : snap.intervalMs
  timer = window.setTimeout(() => { void poll('passive') }, delay)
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
    activeRefresh = null
    pendingSnapshot = undefined
    data = statuses = prevVersion = null
    loading = false
    error = refreshError = ''
    snap = initialLiveSnapshot(loadIntervalMs())
    emit()
  }
}
export function ensureLiveStarted() {
  if (started) return
  started = true
  document.addEventListener('visibilitychange', visibilityChanged)
  if (document.hidden) visibilityChanged()
  else if (!loading) void poll('passive')
}
export async function manualRefreshLive() { await refresh(true) }
export function setLiveIntervalMs(intervalMs: number) { saveIntervalMs(intervalMs); snap = reduceLive(snap, { type: 'interval', intervalMs }); emit(); schedule() }
export async function refreshLiveNow() { await refresh(false) }
