import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls = vi.hoisted(() => ({
  rpc: vi.fn(),
  insert: vi.fn(),
}))

vi.mock('../src/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      select: () => ({ in: async () => ({ data: [], error: null }) }),
      insert: (row: unknown) => calls.insert(table, row),
    }),
    rpc: (name: string, args: unknown) => calls.rpc(name, args),
  },
}))

import { cancelSaveJob, getSaveJob, resetSaveJob, startSaveJob, type SaveRow } from '../src/production/saveJob'

function row(po: string): SaveRow {
  return {
    title: po,
    buyer: 'B',
    po,
    quantity: 10,
    department_id: 'd1',
    planned_start: '2026-12-26',
    planned_end: '2027-01-10',
    priority: 3,
    identity: po,
    article: { designNo: 'D1', design: 'X', article: 'A1', product: 'P', size: 'M', colour: 'Red', process: 'C' } as any,
  }
}

describe('saveJob', () => {
  beforeEach(() => {
    resetSaveJob()
    calls.rpc.mockReset().mockImplementation(async (_n: string, a: { cmd: { identity: string } }) => ({ data: `line-${a.cmd.identity}`, error: null }))
    calls.insert.mockReset().mockResolvedValue({ error: null })
  })

  it('saves all rows, skips duplicate identities and updates progress', async () => {
    await startSaveJob([row('P1'), row('P1'), row('P2')], 'u1')
    const job = getSaveJob()
    expect(job.state).toBe('done')
    expect(job.total).toBe(2)
    expect(job.processed).toBe(2)
    expect(job.created).toBe(2)
    expect(job.updated).toBe(0)
    expect(job.failed).toEqual([])
    expect(calls.rpc).toHaveBeenCalledTimes(2)
    expect(calls.insert).toHaveBeenCalledTimes(2)
    expect(calls.insert.mock.calls[0][1]).toMatchObject({ created_by: 'u1', quantity: 10 })
  })

  it('records failures per row and keeps going', async () => {
    calls.rpc
      .mockResolvedValueOnce({ data: null, error: { message: 'boom' } })
      .mockResolvedValueOnce({ data: 'line-P2', error: null })
    await startSaveJob([row('P1'), row('P2')], 'u1')
    const job = getSaveJob()
    expect(job.state).toBe('done')
    expect(job.created).toBe(1)
    expect(job.failed).toEqual(['P1: boom'])
  })

  it('preserves imported production balances and PP date separately from planned task start', async () => {
    const order = row('P2')
    Object.assign(order.article, { warehouse: 8, issued: 7, packed: 5, pp: '2026-12-11' })
    await startSaveJob([order], 'u1')
    expect(calls.rpc.mock.calls[0][1].cmd.data).toMatchObject({ warehouse: 8, issued: 7, packed: 5, pp: '2026-12-11' })
  })

  it('stops when cancelled and marks the job cancelled', async () => {
    calls.rpc.mockImplementation(async () => {
      cancelSaveJob()
      return { data: 'line', error: null }
    })
    await startSaveJob([row('P1'), row('P2'), row('P3')], 'u1')
    const job = getSaveJob()
    expect(job.state).toBe('done')
    expect(job.cancelled).toBe(true)
    expect(job.processed).toBe(1)
  })
})
