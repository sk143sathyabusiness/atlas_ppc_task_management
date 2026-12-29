// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const BASE = 'http://engine.test'

const supabaseMock = vi.hoisted(() => ({
  auth: {
    getSession: vi.fn(async () => ({ data: { session: { access_token: 'session-token-1' } } })),
  },
}))
vi.mock('../src/lib/supabase', () => ({ supabase: supabaseMock }))

function ok(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

describe('engineClient', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubEnv('VITE_ENGINE_API_URL', BASE)
    localStorage.clear()
    vi.stubGlobal('fetch', vi.fn(() => ok({ ok: true })))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('uploadSource posts FormData with role and file', async () => {
    const { uploadSource } = await import('../src/production/engineClient')
    const file = new File(['x'], 'm.xlsx')
    await uploadSource('meeting', file)
    const [url, init] = (fetch as any).mock.calls[0]
    expect(url).toBe(`${BASE}/api/upload`)
    expect(init.method).toBe('POST')
    expect((init.body as FormData).get('role')).toBe('meeting')
    expect((init.body as FormData).get('file')).toBe(file)
  })

  it('setDriveLink posts role and link', async () => {
    const { setDriveLink } = await import('../src/production/engineClient')
    await setDriveLink('bom', 'https://drive.google.com/file/d/1')
    const [url, init] = (fetch as any).mock.calls[0]
    expect(url).toBe(`${BASE}/api/sources/drive`)
    expect(JSON.parse(init.body)).toEqual({ role: 'bom', link: 'https://drive.google.com/file/d/1' })
  })

  it('setOneDriveLink posts role and link', async () => {
    const { setOneDriveLink } = await import('../src/production/engineClient')
    await setOneDriveLink('plan', 'https://1drv.ms/x/s!a')
    const [url, init] = (fetch as any).mock.calls[0]
    expect(url).toBe(`${BASE}/api/sources/onedrive`)
    expect(JSON.parse(init.body)).toEqual({ role: 'plan', link: 'https://1drv.ms/x/s!a' })
  })

  it('getStatuses gets sources status', async () => {
    const { getStatuses } = await import('../src/production/engineClient')
    await getStatuses()
    expect((fetch as any).mock.calls[0][0]).toBe(`${BASE}/api/sources/status`)
  })

  it('refreshSources posts sources refresh', async () => {
    const { refreshSources } = await import('../src/production/engineClient')
    await refreshSources()
    const [url, init] = (fetch as any).mock.calls[0]
    expect(url).toBe(`${BASE}/api/sources/refresh`)
    expect(init.method).toBe('POST')
  })

  it('fetchStatus gets trims status', async () => {
    const { fetchStatus } = await import('../src/production/engineClient')
    await fetchStatus()
    expect((fetch as any).mock.calls[0][0]).toBe(`${BASE}/api/trims/status`)
  })

  it('fetchArticles gets trims articles', async () => {
    const { fetchArticles } = await import('../src/production/engineClient')
    await fetchArticles()
    expect((fetch as any).mock.calls[0][0]).toBe(`${BASE}/api/trims/articles`)
  })

  it('runRefresh posts trims refresh', async () => {
    const { runRefresh } = await import('../src/production/engineClient')
    await runRefresh()
    const [url, init] = (fetch as any).mock.calls[0]
    expect(url).toBe(`${BASE}/api/trims/refresh`)
    expect(init.method).toBe('POST')
  })

  it('every request sends the Supabase bearer token and no static API key', async () => {
    const { getStatuses } = await import('../src/production/engineClient')
    await getStatuses()
    const init = (fetch as any).mock.calls[0][1]
    expect(init.headers.Authorization).toBe('Bearer session-token-1')
    expect(init.headers['X-Atlas-Key']).toBeUndefined()
    expect(init.headers['X-Atlas-User']).toBeUndefined()
  })

  it('non-2xx throws with server detail message', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ detail: 'bad link' }), { status: 422, headers: { 'Content-Type': 'application/json' } }))))
    const { getStatuses } = await import('../src/production/engineClient')
    await expect(getStatuses()).rejects.toThrow('bad link')
  })

  it('retries network failures for read requests and succeeds', async () => {
    vi.useFakeTimers()
    try {
      const fetchMock = vi.fn()
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))
        .mockResolvedValueOnce(new Response(JSON.stringify({
          sources: Object.fromEntries(['meeting', 'bom', 'master', 'plan'].map(role => [role, { role, has_document: true }])),
        }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      vi.stubGlobal('fetch', fetchMock)
      const { getStatuses } = await import('../src/production/engineClient')
      const pending = getStatuses()
      const assertion = expect(pending).resolves.toMatchObject({ plan: { has_document: true } })
      await vi.runAllTimersAsync()
      await assertion
      expect(fetchMock).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('retries upload network failures with the same form payload', async () => {
    vi.useFakeTimers()
    try {
      const fetchMock = vi.fn()
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))
        .mockResolvedValueOnce(new Response(JSON.stringify({ role: 'plan', source_kind: 'upload', location: 'plan.xlsb', has_document: true }), {
          status: 200, headers: { 'Content-Type': 'application/json' },
        }))
      vi.stubGlobal('fetch', fetchMock)
      const { uploadSource } = await import('../src/production/engineClient')
      const file = new File(['x'], 'plan.xlsb')
      const pending = uploadSource('plan', file)
      const assertion = expect(pending).resolves.toMatchObject({ role: 'plan' })
      await vi.runAllTimersAsync()
      await assertion
      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(fetchMock.mock.calls[0][1].body).toBe(fetchMock.mock.calls[1][1].body)
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not retry non-idempotent writes after a network failure', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)
    const { addReceipt } = await import('../src/production/engineClient')
    await expect(addReceipt({ article_id: 'a1', trim_group: 'Thread', qty: 2, reference: 'R1' }))
      .rejects.toThrow(/unable to reach/i)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
