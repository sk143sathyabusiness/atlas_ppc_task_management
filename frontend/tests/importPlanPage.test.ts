import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import React from 'react'
import { act } from 'react'

const mocks = vi.hoisted(() => ({
  getStatuses: vi.fn(async () => ({
    meeting: { role: 'meeting', source_kind: 'upload', location: 'm.xlsx', original_name: 'm.xlsx', last_synced: '2026-12-25T10:00:00Z', last_error: null, has_document: true },
    bom: { role: 'bom', source_kind: null, location: null, original_name: null, last_synced: null, last_error: 'bad', has_document: false },
    master: { role: 'master', source_kind: null, location: null, original_name: null, last_synced: null, last_error: null, has_document: false },
    plan: { role: 'plan', source_kind: null, location: null, original_name: null, last_synced: null, last_error: null, has_document: false },
  })),
  refreshSources: vi.fn(async () => ({
    meeting: { role: 'meeting', source_kind: 'upload', location: 'm.xlsx', original_name: 'm.xlsx', last_synced: '2026-12-25T10:00:00Z', last_error: null, has_document: true },
    bom: { role: 'bom', source_kind: 'drive', location: 'd', original_name: 'b', last_synced: '2026-12-25T10:01:00Z', last_error: null, has_document: true },
    master: { role: 'master', source_kind: null, location: null, original_name: null, last_synced: null, last_error: null, has_document: false },
    plan: { role: 'plan', source_kind: null, location: null, original_name: null, last_synced: null, last_error: null, has_document: false },
  })),
  uploadSource: vi.fn(async () => ({ role: 'meeting', source_kind: 'upload', location: 'm.xlsx', original_name: 'm.xlsx', last_synced: '2026-12-25T10:00:00Z', last_error: null, has_document: true })),
  setDriveLink: vi.fn(async () => ({ role: 'bom', source_kind: 'drive', location: 'link', original_name: null, last_synced: '2026-12-25T10:00:00Z', last_error: null, has_document: true })),
  setOneDriveLink: vi.fn(async () => ({ role: 'master', source_kind: 'onedrive', location: 'link', original_name: null, last_synced: '2026-12-25T10:00:00Z', last_error: null, has_document: true })),
  runRefresh: vi.fn(async () => ({ job_id: 'j1' })),
  fetchStatus: vi.fn(async () => ({ version: null, as_of: null, data_available: false, error: null })),
  fetchArticles: vi.fn(async () => ({ articles: [], as_of: null, version: null })),
  syncTrackerHistory: vi.fn(async () => ({ history: [], open: 0, breach: 0, watch: 0, new: 0, trim_stages: {} })),
}))

vi.mock('../src/production/engineClient', () => mocks)
vi.mock('../src/hooks/usePermissions', () => ({ useMyPermissions: () => ({ has: () => true }) }))
vi.mock('../src/hooks/useDepartments', () => ({ useDepartments: () => ({ data: [{ id: 'd1', name: 'Cutting' }] }) }))
vi.mock('../src/hooks/useProfiles', () => ({ useProfiles: () => ({ data: [{ id: 'u1' }] }) }))
vi.mock('../src/production/import', () => ({ readProduction: vi.fn(async () => ({ lines: [] })), identityKey: (c: any) => c.po }))
vi.mock('../src/lib/planFile', () => ({ readPlanFile: vi.fn(async () => []), isPlanFile: () => false }))
vi.mock('../src/lib/planImport', () => ({ parseWorkbook: () => ({ lines: [] }) }))
vi.mock('../src/lib/supabase', () => ({ supabase: { from: () => ({ select: () => ({ in: async () => ({ data: [], error: null }) }) }), rpc: async () => ({ error: null, data: 'l1' }) } }))
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<any>('react-router-dom')
  return { ...actual, Link: ({ children, to }: any) => React.createElement('a', { href: to }, children) }
})

import { MemoryRouter } from 'react-router-dom'
import { ImportPlanPage } from '../src/pages/ImportPlanPage'

async function flush() {
  await act(async () => { await Promise.resolve() })
  await act(async () => { await Promise.resolve() })
}

describe('ImportPlanPage', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    for (const fn of Object.values(mocks)) (fn as any).mockClear?.()
  })
  afterEach(() => { cleanup(); vi.useRealTimers() })

  async function renderPage() {
    render(React.createElement(MemoryRouter, null, React.createElement(ImportPlanPage)))
    await flush()
  }

  it('renders four slots: Meeting, BOM, Trims Master, Factory Plan', async () => {
    await renderPage()
    expect(screen.getByText('Meeting File')).toBeTruthy()
    expect(screen.getByText('BOM')).toBeTruthy()
    expect(screen.getByText('Trims Master')).toBeTruthy()
    expect(screen.getByText('Factory Plan')).toBeTruthy()
  })

  it('each slot shows Upload, Drive, OneDrive tabs', async () => {
    await renderPage()
    expect(screen.getAllByRole('button', { name: 'Upload' }).length).toBe(5)
    expect(screen.getAllByRole('button', { name: 'Drive' }).length).toBe(5)
    expect(screen.getAllByRole('button', { name: 'OneDrive' }).length).toBe(5)
  })

  it('switching to Drive shows link input and submit calls setDriveLink', async () => {
    await renderPage()
    fireEvent.click(screen.getAllByRole('button', { name: 'Drive' })[1])
    fireEvent.change(screen.getAllByPlaceholderText('https://drive.google.com/...')[0], { target: { value: 'https://drive.google.com/file/d/1' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Connect' })[0])
    await flush()
    expect(mocks.setDriveLink).toHaveBeenCalledWith('bom', 'https://drive.google.com/file/d/1')
  })

  it('switching to OneDrive shows link input and submit calls setOneDriveLink', async () => {
    await renderPage()
    fireEvent.click(screen.getAllByRole('button', { name: 'OneDrive' })[2])
    fireEvent.change(screen.getAllByPlaceholderText('https://1drv.ms/...')[0], { target: { value: 'https://1drv.ms/x/s!a' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Connect' })[0])
    await flush()
    expect(mocks.setOneDriveLink).toHaveBeenCalledWith('master', 'https://1drv.ms/x/s!a')
  })

  it('status chip shows source and last error', async () => {
    await renderPage()
    expect(screen.getByText(/Source: upload/)).toBeTruthy()
    expect(screen.getByText('bad')).toBeTruthy()
  })

  it('Refresh now button calls refreshSources', async () => {
    await renderPage()
    const btn = screen.getAllByRole('button', { name: /Refresh/i })[0]
    fireEvent.click(btn)
    await flush()
    expect(mocks.refreshSources).toHaveBeenCalled()
  })

  it('poll calls getStatuses on interval while mounted', async () => {
    await renderPage()
    const before = mocks.getStatuses.mock.calls.length
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
    expect(mocks.getStatuses.mock.calls.length).toBeGreaterThan(before)
  })
})
