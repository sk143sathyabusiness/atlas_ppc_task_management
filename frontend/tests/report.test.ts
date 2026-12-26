import { describe, expect, it } from 'vitest'
import { buildReport, reportRows, REPORT_COLUMNS, toCsv } from '../src/production/report'

const article = (over: any = {}) => ({
  id: over.id ?? 'a1', ordered: 100, packed: 0, shipped: 0, pp: '2026-12-20', ex_factory: '2026-12-30',
  cutting: 0, sewing: 0, checking: 0,
  discrepancy: { kind: 'ok' }, bom_match: 'unique', master_match: 'unique',
  coverage: { status: 'covered' }, packing_readiness: 'not_started',
  ageing: { days: 5, bucket: '0-7', ex_days: -5, ex_overdue: false, shipped: false },
  ...over,
})

describe('buildReport', () => {
  it('aggregates counts', () => {
    const r = buildReport([
      article({ id:'1', discrepancy:{kind:'missing'}, bom_match:'missing', master_match:'missing', coverage:{status:'missing'}, ordered:100, packed:10, shipped:0, cutting:100, cutting_target:100, sewing:100, sewing_target:100, checking:100, checking_target:100, stages:{cutting:{qty:100,target:100,status:'complete'},sewing:{qty:100,target:100,status:'complete'},checking:{qty:100,target:100,status:'complete'}}, ageing:{bucket:'31+', days:40, ex_days:1, ex_overdue:true, shipped:false} }),
      article({ id:'2', packed:100, shipped:100, cutting:1, sewing:1, checking:1, packing_readiness:'packed', ageing:{bucket:'0-7', days:1, ex_days:-2, ex_overdue:false, shipped:true} }),
    ] as any, [{ status:'draft' }, { status:'released' }] as any)
    expect(r.articles.total).toBe(2)
    expect(r.articles.packed).toBe(2)
    expect(r.articles.shipped).toBe(1)
    expect(r.warehouse.missing).toBe(1)
    expect(r.warehouse.ok).toBe(1)
    expect(r.stages.cutting).toBe(2)
    expect(r.stages.sewing).toBe(2)
    expect(r.stages.checking).toBe(2)
    expect(r.trims.bom_missing).toBe(1)
    expect(r.packing.short).toBe(1)
    expect(r.packing.packed).toBe(1)
    expect(r.ageing['31+']).toBe(1)
    expect(r.tasks.draft).toBe(1)
    expect(r.tasks.released).toBe(1)
  })

  it('handles empty input', () => {
    const r = buildReport([], [])
    expect(r.articles.total).toBe(0)
    expect(r.tasks.released).toBe(0)
  })
})

describe('toCsv', () => {
  it('keeps multiple department tasks and their ETAs on one article line', () => {
    const rows = reportRows([article()], [
      { article_id: 'a1', department:'packing', status:'draft', eta:'2027-01-01', assignee_name:'Ann' },
      { article_id: 'a1', department:'sewing', status:'released', eta:'2026-12-27', assignee_name:'Raj' },
      { article_id: 'a2', department:'trims', status:'draft', assignee_name:'Amy' },
    ] as any)
    const csv = toCsv(rows, REPORT_COLUMNS)
    expect(csv.split('\n')).toHaveLength(2)
    expect(csv).toContain('2027-01-01')
    expect(csv).toContain('Raj')
    expect(csv).not.toContain('Amy')
  })
  it('makes stable header and neutralizes formulas', () => {
    const csv = toCsv([{ id:'=SUM(A1)', buyer:'+x', note:"hello, \"q\"" }] as any, ['id','buyer','note'])
    const lines = csv.split('\n')
    expect(lines[0]).toBe('id,buyer,note')
    expect(lines[1]).toContain("'=SUM(A1)")
    expect(lines[1]).toContain("'+x")
  })
})
