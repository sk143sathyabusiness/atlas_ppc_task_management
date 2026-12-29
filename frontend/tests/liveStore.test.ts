import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ensureLiveStarted, getLiveState, manualRefreshLive, refreshLiveNow, subscribeLive } from '../src/production/liveStore'

const ready = { version: ['m', 'b', 't', 'p'], as_of: '2026-12-27', data_available: true, error: null }
const waiting = { version: null, as_of: null, data_available: false, error: null }
const articles = { version: ready.version, as_of: ready.as_of, articles: [{ id: '1', po: 'PO-42', buyer: 'Atlas' }] }
const sources = Object.fromEntries(['meeting', 'bom', 'master', 'plan'].map(role => [role, {
  role, source_kind: 'upload', location: `${role}.xlsx`, original_name: `${role}.xlsx`,
  last_synced: '2026-12-27T10:00:00Z', last_error: null, has_document: true,
}]))

describe('live engine snapshots', () => {
  const status = vi.fn<() => Promise<Response>>()
  const refresh = vi.fn<() => Promise<Response>>()
  const readSources = vi.fn<() => Promise<Response>>()
  const readArticles = vi.fn<() => Promise<Response>>()
  let requests: string[]
  let unsubscribe: () => void

  beforeEach(() => {
    vi.useFakeTimers()
    requests = []
    status.mockReset().mockImplementation(async () => Response.json(ready))
    refresh.mockReset().mockImplementation(async () => Response.json(sources))
    readSources.mockReset().mockImplementation(async () => Response.json({ sources }))
    readArticles.mockReset().mockImplementation(async () => Response.json(articles))
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const request = `${init.method ?? 'GET'} ${new URL(url, 'http://localhost').pathname}`
      requests.push(request)
      switch (request) {
        case 'GET /api/sources/status': return readSources()
        case 'POST /api/sources/refresh': return refresh()
        case 'POST /api/trims/refresh': return Response.json({ job_id: 'job' })
        case 'GET /api/trims/status': return status()
        case 'GET /api/trims/articles': return readArticles()
        default: throw new Error(`Unexpected request: ${request}`)
      }
    })
    unsubscribe = subscribeLive(() => {})
  })

  afterEach(() => {
    unsubscribe()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('builds after upload/link without history and waits until the snapshot is available', async () => {
    status.mockResolvedValueOnce(Response.json(waiting))
    const updating = refreshLiveNow()
    await vi.advanceTimersByTimeAsync(0)
    expect(getLiveState().loading).toBe(true)
    expect(readArticles).not.toHaveBeenCalled()
    await vi.runAllTimersAsync()
    await updating
    expect(requests).toEqual([
      'GET /api/sources/status', 'POST /api/trims/refresh', 'GET /api/trims/status',
      'GET /api/trims/status', 'GET /api/trims/articles',
    ])
    expect(getLiveState().data?.articles[0].po).toBe('PO-42')
  })

  it('refreshes sources before the engine and accepts a same-version cache hit on Refresh all', async () => {
    await refreshLiveNow()
    requests.length = 0
    await Promise.all([manualRefreshLive(), manualRefreshLive()])
    expect(requests).toEqual([
      'POST /api/sources/refresh', 'POST /api/trims/refresh', 'GET /api/trims/status', 'GET /api/trims/articles',
    ])
    expect(getLiveState()).toMatchObject({ loading: false, error: '', data: articles })
  })

  it('keeps startup and interval polls read-only even when every source is ready', async () => {
    ensureLiveStarted()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(readArticles).toHaveBeenCalledTimes(2)
    expect(requests.every(r => r.startsWith('GET '))).toBe(true)
  })

  it('shows progress without starting the engine when a core file is still missing', async () => {
    readSources.mockResolvedValueOnce(Response.json({ ...sources, plan: { has_document: false }, history: { has_document: true } }))
    await refreshLiveNow()
    expect(getLiveState().statuses?.plan.has_document).toBe(false)
    expect(requests).not.toContain('POST /api/trims/refresh')
    expect(getLiveState().error).toMatch(/missing.*plan/i)
  })

  it('reports a source refresh request failure instead of rebuilding with old documents', async () => {
    refresh.mockResolvedValueOnce(Response.json({ detail: 'Drive unavailable' }, { status: 502 }))
    await manualRefreshLive()
    expect(getLiveState().error).toContain('Drive unavailable')
    expect(requests).not.toContain('POST /api/trims/refresh')
  })

  it('identifies missing inputs when the user explicitly requests Refresh all', async () => {
    refresh.mockResolvedValueOnce(Response.json({ ...sources, plan: { has_document: false } }))
    await manualRefreshLive()
    expect(getLiveState().error).toMatch(/plan/i)
    expect(requests).not.toContain('POST /api/trims/refresh')
  })

  it('reports a per-file sync error even when the source retained its previous document', async () => {
    refresh.mockResolvedValueOnce(Response.json({ ...sources, bom: { ...sources.bom, last_error: 'access denied' } }))
    await manualRefreshLive()
    expect(getLiveState().error).toMatch(/bom.*access denied/i)
    expect(requests).not.toContain('POST /api/trims/refresh')
  })

  it('prioritizes engine errors over cached data and keeps them visible across passive reads', async () => {
    ensureLiveStarted()
    await vi.advanceTimersByTimeAsync(0)
    status.mockResolvedValueOnce(Response.json({ ...ready, error: 'Invalid meeting workbook' }))
    await refreshLiveNow()
    expect(readArticles).toHaveBeenCalledTimes(1)
    expect(getLiveState().error).toContain('Invalid meeting workbook')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(getLiveState().error).toContain('Invalid meeting workbook')
    await manualRefreshLive()
    expect(getLiveState().error).toBe('')
  })

  it('stops waiting with a useful error if the engine never produces a snapshot', async () => {
    status.mockImplementation(async () => Response.json(waiting))
    const updating = refreshLiveNow()
    await vi.runAllTimersAsync()
    await updating
    expect(getLiveState().loading).toBe(false)
    expect(getLiveState().error).toMatch(/timed out|try again/i)
    expect(readArticles).not.toHaveBeenCalled()
  })

  it('rejects articles from a different snapshot', async () => {
    readArticles.mockResolvedValueOnce(Response.json({ ...articles, version: ['old'] }))
    await manualRefreshLive()
    expect(getLiveState().data).toBeNull()
    expect(getLiveState().error).toMatch(/snapshot|version|refresh/i)
  })

  it('removes the previous plan during replacement and never republishes it after a failed refresh', async () => {
    ensureLiveStarted()
    await vi.advanceTimersByTimeAsync(0)
    expect(getLiveState().data?.articles[0].po).toBe('PO-42')
    status.mockResolvedValueOnce(Response.json({ ...ready, error: 'Bad workbook' }))
    const replacing = refreshLiveNow()
    expect(getLiveState().data).toBeNull()
    await replacing
    await vi.advanceTimersByTimeAsync(60_000)
    expect(getLiveState().data).toBeNull()
    expect(getLiveState().error).toContain('Bad workbook')
  })

  it('rejects a previous version on passive retry after a same-day replacement', async () => {
    ensureLiveStarted()
    await vi.advanceTimersByTimeAsync(0)
    const version = ['new', 'b', 't', 'p']
    status.mockResolvedValueOnce(Response.json({ ...ready, version }))
    await refreshLiveNow()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(getLiveState().data).toBeNull()
    readArticles.mockImplementation(async () => Response.json({ ...articles, version, articles: [{ po: 'PO-99' }] }))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(getLiveState().data?.articles[0].po).toBe('PO-99')
  })

  it('recovers a failed article read on a passive retry without another rebuild', async () => {
    ensureLiveStarted()
    await vi.advanceTimersByTimeAsync(0)
    readArticles.mockRejectedValue(new Error('articles unavailable'))
    const updating = manualRefreshLive()
    await vi.advanceTimersByTimeAsync(20_000)
    await updating
    expect(getLiveState().error).toMatch(/unable to reach/i)
    readArticles.mockImplementation(async () => Response.json(articles))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(getLiveState()).toMatchObject({ data: articles, loading: false, error: '' })
    expect(requests.filter(r => r === 'POST /api/trims/refresh')).toHaveLength(1)
  })

  it('ignores a late failure from the passive poll superseded by Refresh all', async () => {
    let reject!: (error: Error) => void
    readArticles.mockReturnValueOnce(new Promise((_, fail) => { reject = fail }))
    ensureLiveStarted()
    await vi.advanceTimersByTimeAsync(0)
    await manualRefreshLive()
    reject(new Error('old request'))
    await vi.advanceTimersByTimeAsync(0)
    expect(getLiveState()).toMatchObject({ data: articles, loading: false, error: '' })
  })

  it('abandons pending status checks when the last subscriber leaves', async () => {
    status.mockResolvedValueOnce(Response.json(waiting))
    const updating = refreshLiveNow()
    await vi.advanceTimersByTimeAsync(0)
    unsubscribe()
    await vi.runAllTimersAsync()
    await updating
    expect(status).toHaveBeenCalledTimes(1)
    expect(readArticles).not.toHaveBeenCalled()
    expect(getLiveState().data).toBeNull()
  })

  it('serializes an upload arriving during an engine refresh and discards the superseded result', async () => {
    let finish!: (response: Response) => void
    status.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const first = manualRefreshLive()
    await vi.advanceTimersByTimeAsync(0)
    const latest = refreshLiveNow()
    await vi.advanceTimersByTimeAsync(0)
    expect(requests.filter(r => r === 'POST /api/trims/refresh')).toHaveLength(1)
    finish(Response.json({ ...ready, error: 'obsolete failure' }))
    await Promise.all([first, latest])
    expect(requests.filter(r => r === 'POST /api/trims/refresh')).toHaveLength(2)
    expect(readArticles).toHaveBeenCalledTimes(1)
    expect(getLiveState()).toMatchObject({ data: articles, loading: false, error: '' })
  })

  it('retains a queued Refresh all when another upload finishes before the queue drains', async () => {
    await Promise.all([refreshLiveNow(), manualRefreshLive(), refreshLiveNow()])
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(requests.filter(r => r === 'POST /api/trims/refresh')).toHaveLength(1)
    expect(getLiveState().data).toEqual(articles)
  })
})
