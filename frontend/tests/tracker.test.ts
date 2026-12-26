import { describe, expect, it } from 'vitest'
import type { EngineArticle, Tracker, TrackerCheck, TrackerState } from '../src/production/engineClient'
import { articleEtas, etaTone, flattenAlerts, focusState, matchesTrackerFilter, poEtas, poTrackerRows, shortEta, trackerCsvRows, worstState } from '../src/production/tracker'
import type { Assignment } from '../src/production/tasks'

function tracker(state: TrackerState, alerts: Tracker['alerts'] = []): Tracker {
  const check = (s: TrackerState): TrackerCheck => ({ state: s, label: s })
  return {
    state,
    alerts,
    ageing: { pp_days: 25, pp_bucket: '15-30' },
    checks: {
      wh: { ...check('ok'), wh_qty: 100, ordered: 100, shortfall: 0 },
      fabric: { ...check('ok'), status: 'OK', date: null },
      cutting: { ...check('ok'), qty: 100, ordered: 100, pct: 100, expected_pct: 80, trims: { state: 'covered', missing: 0, partial: 0, covered: 1, groups: [] } },
      stitching: { ...check('ok'), qty: 100, ordered: 100, pct: 100, expected_pct: 80, trims: { state: 'covered', missing: 0, partial: 0, covered: 1, groups: [] } },
      packing: {
        ...check('ok'), packed: 100, goods_ready: 100,
        vs_po: { state: 'ok', label: '100/100', pct: 100, target: 100, shortfall: 0 },
        vs_target: { state: 'ok', label: '100/100', pct: 100, target: 100, shortfall: 0 },
      },
      ex: { ...check('info'), days_to_ex: 10, ex_days: -10, ex_overdue: false, shipped: false },
    },
  }
}

function article(id: string, po: string, t: Tracker, extra: Partial<EngineArticle> = {}): EngineArticle {
  return { id, buyer: 'BUYER', po, article: id, pp: '2026-12-01', ex: '2027-01-05', ordered: 100, packed: 100, shipped: 0, tracker: t, ...extra } as EngineArticle
}

describe('tracker helpers', () => {
  it('picks the worst state by rank', () => {
    expect(worstState(['ok', 'watch', 'unknown', 'breach'])).toBe('breach')
    expect(worstState(['ok', 'info'])).toBe('info')
    expect(worstState([null, undefined])).toBe('ok')
  })

  it('focuses a check and filters by state', () => {
    const t = tracker('watch')
    t.checks.wh.state = 'breach'
    const a = article('A1', 'PO1', t)
    expect(focusState(a, 'all')).toBe('watch')
    expect(focusState(a, 'wh')).toBe('breach')
    expect(focusState(a, 'cutting')).toBe('ok')
    expect(matchesTrackerFilter(a, 'wh', 'breach')).toBe(true)
    expect(matchesTrackerFilter(a, 'cutting', 'breach')).toBe(false)
    expect(matchesTrackerFilter(a, 'cutting', 'ok')).toBe(true)
    expect(matchesTrackerFilter(a, 'cutting', 'all')).toBe(true)
    expect(focusState(article('A2', 'PO1', tracker('ok'), { tracker: null }), 'all')).toBe('unknown')
  })

  it('rolls articles up per PO with worst states and alert counts', () => {
    const t1 = tracker('ok')
    const t2 = tracker('breach', [{ key: 'wh_short', label: 'WH qty short', severity: 'breach', detail: 'WH 60 of 100.' }])
    t2.checks.cutting.state = 'watch'
    const rows = poTrackerRows([
      article('A1', 'PO1', t1),
      article('A2', 'PO1', t2, { ordered: 50, packed: 20 }),
      article('A3', 'PO2', t1, { buyer: 'OTHER' }),
    ])
    expect(rows).toHaveLength(2)
    const po1 = rows.find((r) => r.po === 'PO1')!
    expect(po1.articles).toBe(2)
    expect(po1.ordered).toBe(150)
    expect(po1.packed).toBe(120)
    expect(po1.state).toBe('breach')
    expect(po1.cutting).toBe('watch')
    expect(po1.exDate).toBe('2027-01-05')
    expect(po1.breach).toBe(1)
    expect(po1.alerts).toHaveLength(1)
    expect(po1.alerts[0].articleId).toBe('A2')
    expect(rows[0].po).toBe('PO1')
  })

  it('flattens alerts sorted by severity', () => {
    const t1 = tracker('watch', [{ key: 'ex_at_risk', label: 'Ex-factory at risk', severity: 'watch', detail: 'x' }])
    const t2 = tracker('breach', [{ key: 'ex_overdue', label: 'Ex-factory overdue', severity: 'breach', detail: 'y' }])
    const alerts = flattenAlerts([article('A1', 'PO1', t1), article('A2', 'PO2', t2)])
    expect(alerts.map((a) => a.severity)).toEqual(['breach', 'watch'])
    expect(alerts[0].key).toBe('ex_overdue')
  })

  it('writes tracker CSV rows with all five checks', () => {
    const rows = trackerCsvRows([article('A1', 'PO1', tracker('ok'))])
    expect(rows).toHaveLength(1)
    expect(rows[0][0]).toBe('BUYER')
    expect(rows[0][1]).toBe('PO1')
    expect(rows[0][4]).toBe('OK')
    expect(rows[0][12]).toBe('ok')
  })

  it('collects the task ETA per department and per PO', () => {
    const task = (id: string, article_id: string, department: string, eta: string | null, status: 'draft' | 'released' = 'released', assignee_name: string | null = 'Sam') =>
      ({ id, article_id, department, eta, status, assignee_name, factory: '', location: '', assignee_id: null, resolution_path: 'employee' }) as Assignment
    const tasks = [
      task('T1', 'A1', 'cutting', '2026-12-28'),
      task('T2', 'A1', 'cutting', '2026-12-30'),
      task('T3', 'A1', 'packing', '2027-01-03', 'draft', 'Ravi'),
      task('T4', 'A2', 'sewing', '2026-12-29'),
      task('T5', 'A2', 'packing', '2027-01-02'),
    ]
    const rows = [article('A1', 'PO1', tracker('ok')), article('A2', 'PO1', tracker('ok')), article('A3', 'PO2', tracker('ok'))]
    const perArticle = articleEtas(tasks)
    expect(perArticle.get('A1')?.map((s) => `${s.department}:${s.eta}`)).toEqual(['cutting:2026-12-28', 'packing:2027-01-03'])
    expect(perArticle.get('A1')?.[1].assignee).toBe('Ravi')
    const perPo = poEtas(rows, tasks)
    const po1 = perPo.get(rows[0].tracker ? poTrackerRows(rows)[0].key : '') ?? perPo.get('BUYER|PO1')
    expect(po1?.map((s) => `${s.department}:${s.eta}`)).toEqual(['cutting:2026-12-28', 'sewing:2026-12-29', 'packing:2027-01-02'])
    expect(perPo.has('BUYER|PO2')).toBe(false)
  })

  it('tones an ETA as late, today or planned', () => {
    expect(etaTone('2026-12-25', '2026-12-26')).toBe('breach')
    expect(etaTone('2026-12-26', '2026-12-26')).toBe('watch')
    expect(etaTone('2026-12-28', '2026-12-26')).toBe('ok')
    expect(etaTone(null, '2026-12-26')).toBe('unknown')
    expect(shortEta('2026-12-28')).toBe('28 Dec')
    expect(shortEta(null)).toBe('No ETA')
  })
})
