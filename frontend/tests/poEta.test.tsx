import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MonthWeekBoard } from '../src/components/MonthWeekBoard'
import { PoTrackerBoard } from '../src/components/PoTrackerBoard'
import { PoTrackerPage } from '../src/pages/PoTrackerPage'
import type { EngineArticle, Tracker } from '../src/production/engineClient'
import { monthWeekGroups } from '../src/production/monthWeek'
import { flattenAlerts, poTrackerRows, trackerCsvRows } from '../src/production/tracker'

const live = { data: { articles: [] as EngineArticle[] }, state: 'live', intervalMs: 15000 }
vi.mock('../src/hooks/useTaskDesk', () => ({ useTaskDesk: () => ({ live, articles: live.data.articles, tasks: [] }) }))
vi.mock('../src/hooks/useLiveUpdate', () => ({ useLiveUpdate: () => live }))

function article(id: string, ex: string | null, extra: Partial<EngineArticle> = {}) {
  return { id, article: id, buyer: 'North', po: 'PO1', pp: '2026-12-10', ex, ordered: 10, shipped: 0, ...extra } as EngineArticle
}

const ok = { state: 'ok', label: 'OK' } as const
const tracker = {
  state: 'ok', alerts: [], ageing: { pp_days: 16 },
  checks: {
    wh: ok, fabric: ok, cutting: ok, stitching: ok, packing: { ...ok, vs_po: ok, vs_target: ok },
    ex: { state: 'info', shipped: false, days_to_ex: 99, ex_days: -99, ex_overdue: false },
  },
} as Tracker

describe('PO ex-factory ETA', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-25T18:31:00Z')) // 26 Dec in Kolkata
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('groups numeric Excel cells with text IDs and keeps zeroes in alerts and CSV', () => {
    const numeric = { ...article('N', null), buyer: 42, po: 305, article: 0, design_no: 7,
      tracker: { ...tracker, alerts: [{ key: 'short', severity: 'breach', label: 'Short', detail: 'Short' }] },
    } as unknown as EngineArticle
    const articles = [numeric, article('B', null, { buyer: ' 42 ', po: '305' })]
    expect(monthWeekGroups(articles, 'pp')[0].pos).toMatchObject([{ buyer: '42', po: '305', articles: 2 }])
    expect(poTrackerRows(articles)).toMatchObject([{ key: '42|305', articles: 2, breach: 1 }])
    expect(flattenAlerts(articles)[0]).toMatchObject({ buyer: '42', po: '305', article: '0', designNo: '7' })
    expect(trackerCsvRows(articles)[0].slice(0, 4)).toEqual(['42', '305', '0', '7'])
  })

  it('keeps the first open date across months, ignoring closed, undated and stale checks', () => {
    const articles = [
      article('Closed', '2026-11-11', { shipped: 50 }),
      article('Later', '2027-01-07', { tracker }),
      article('Missing', '2026-02-30'),
      article('Partial', null, { ex_factory: '2026-12-28T00:00:00Z', shipped: 9 }),
    ]
    const expected = { exDate: '2026-12-28', exDays: -2 }
    expect(poTrackerRows(articles)[0]).toMatchObject({ ...expected, ordered: 40, wh: 'unknown', exOverdue: false })
    const months = monthWeekGroups(articles, 'ex')
    expect(months.map(m => m.key)).toEqual(['2026-11', '2026-12', '2027-01', null])
    for (const month of months) expect(month.pos[0]).toMatchObject({ ...expected, exOverdueDays: null })
  })

  it.each([
    ['2026-12-30', 0, '4d left'], ['2026-12-26', 0, 'Due today'], ['2026-12-24', 1, '2d late'],
    ['2026-12-23', 10, 'Shipped'], [null, 0, 'No ETA'],
  ] as const)('shows the same date and status on both boards: %s, shipped %i', (date, shipped, status) => {
    const articles = [article('A', '2026-12-01', { shipped: 10 }), article('B', date, { shipped })]
    render(<><PoTrackerBoard articles={articles} showHistory={false} />
      <MonthWeekBoard articles={articles} basis="pp" onBasisChange={() => {}} /></>)
    const rows = screen.getAllByRole('row', { name: /PO1/ })
    expect(rows).toHaveLength(2)
    for (const row of rows) {
      expect(row).toHaveTextContent(status)
      if (date && shipped < 10) expect(row).toHaveTextContent(date)
      expect(row).not.toHaveTextContent('2026-12-01')
    }
  })

  it('keeps missing checks unknown, counts POs once and opens article dates in a drawer', () => {
    const articles = [article('A', '2026-12-29'), article('B', '2026-12-27')]
    render(<PoTrackerBoard articles={articles} showHistory={false} />)
    const row = screen.getByRole('row', { name: /PO1/ })
    expect(row).not.toHaveTextContent(/WH ok|Fabric ok|Clear/)
    expect(screen.getByText('No data', { selector: 'p' }).parentElement).toHaveTextContent('No data1')
    fireEvent.click(within(row).getByRole('button'))
    const detail = screen.getByRole('dialog')
    expect(detail).toHaveTextContent('2026-12-29')
    expect(detail).toHaveTextContent('1d left')
    fireEvent.click(within(detail).getByRole('button', { name: /close/i }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('exports only POs matching search and focused status, with the same PO ETA and article days', async () => {
    live.data.articles = [article('A', '2026-12-30', { tracker }), article('B', '2026-12-24'),
      article('C', '2026-12-26', { po: 'PO2' }), article('D', '2026-12-20', { po: 'Other' })]
    let blob: Blob | undefined
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL(value: Blob) { blob = value; return 'blob:tracker' }
      static revokeObjectURL() {}
    })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    render(<MemoryRouter initialEntries={['/po-tracker?focus=ex']}><PoTrackerPage /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('Search tracked articles'), { target: { value: 'PO' } })
    fireEvent.click(screen.getByRole('button', { name: 'Breach' }))
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }))
    const csv = await new Promise<string>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.readAsText(blob!)
    })
    const [, ...rows] = csv.trim().split('\n')
    expect(rows).toHaveLength(2)
    expect(rows[0]).toContain('2026-12-30,4,')
    for (const line of rows) {
      expect(line).toContain('North,PO1,')
      expect(line).toContain('2026-12-24')
      expect(line).toContain('2d late')
    }
    expect(screen.getByRole('row', { name: /PO1/ })).toHaveTextContent('2 art')
    fireEvent.change(screen.getByLabelText('Search tracked articles'), { target: { value: 'absent' } })
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled()
  })
})
