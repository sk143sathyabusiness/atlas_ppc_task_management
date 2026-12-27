import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { PoTrackerBoard } from '../src/components/PoTrackerBoard'
import type { EngineArticle } from '../src/production/engineClient'

const items = [
  { id: 'A', buyer: 'North', po: '001', colour: 'Red', size: 'M', ex: '2026-12-28', ordered: 10, plan_match: 'matched', tracker: { state: 'breach', alerts: [{ key: 'wh', label: 'WH short', severity: 'breach', detail: 'x' }], checks: { wh: { state: 'breach', label: 'WH short' }, fabric: { state: 'ok', label: 'ok' }, cutting: { state: 'ok', label: 'ok' }, stitching: { state: 'ok', label: 'ok' }, packing: { state: 'ok', label: 'ok' } } } },
  { id: 'B', buyer: 'North', po: '001', colour: 'Blue', size: 'S', ex: '2027-01-04', ordered: 90, plan_match: 'missing', tracker: { state: 'ok', alerts: [], checks: { wh: { state: 'ok', label: 'ok' }, fabric: { state: 'ok', label: 'ok' }, cutting: { state: 'ok', label: 'ok' }, stitching: { state: 'ok', label: 'ok' }, packing: { state: 'ok', label: 'ok' } } } },
  { id: 'C', buyer: 'South', po: '002', colour: 'Red', size: 'S', ex: null, ordered: 0, plan_match: null, tracker: { state: 'unknown', alerts: [], checks: { wh: { state: 'unknown', label: '' }, fabric: { state: 'unknown', label: '' }, cutting: { state: 'unknown', label: '' }, stitching: { state: 'unknown', label: '' }, packing: { state: 'unknown', label: '' } } } },
] as EngineArticle[]

function click(name: string) { fireEvent.click(screen.getByRole('button', { name })) }

it('filters columns, switches article/PO scope, and exports the filtered scope', () => {
  const download = vi.fn()
  render(<PoTrackerBoard articles={items} showHistory={false} onExport={download} />)
  click('Filter Plan match')
  fireEvent.click(screen.getByLabelText('Select all'))
  fireEvent.click(screen.getByLabelText('Plan matched'))
  click('Apply')
  expect(screen.getByRole('row', { name: /North/ })).toHaveTextContent('1 art')
  expect(screen.queryByRole('row', { name: /South/ })).toBeNull()
  click('Export CSV')
  expect(download.mock.calls[0][0]).toEqual([items[0]])
  click('Whole POs')
  expect(screen.getByRole('row', { name: /North/ })).toHaveTextContent('2 art')
  click('Export CSV')
  expect(download.mock.calls[1][0]).toEqual(items.slice(0, 2))
  click('Clear filters')
  expect(screen.getByRole('row', { name: /South/ })).toBeVisible()
})

it('shows weekly PO rows with subtotals and keeps no-date rows', () => {
  render(<PoTrackerBoard articles={items} showHistory={false} />)
  click('Week-wise')
  expect(screen.getAllByRole('row', { name: /North/ }).length).toBeGreaterThanOrEqual(1)
  expect(screen.getByText(/No date/)).toBeVisible()
  expect(screen.getAllByText(/28 Dec/).length).toBeGreaterThan(0)
  expect(screen.getAllByText(/Jan/).length).toBeGreaterThan(0)
})

it('sorts ordered numerically and cancels draft edits', () => {
  render(<PoTrackerBoard articles={items} showHistory={false} />)
  click('Filter Ordered')
  click('Sort smallest to largest')
  const rows = within(screen.getByRole('table')).getAllByRole('row').filter(r => r.textContent?.includes('art'))
  expect(rows[0].textContent).toContain('South')
  click('Filter Ordered')
  fireEvent.click(screen.getByLabelText('0'))
  click('Cancel')
  expect(screen.getByRole('row', { name: /South/ })).toBeVisible()
})
