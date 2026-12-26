import { describe, expect, it } from 'vitest'
import type { EngineArticle, Tracker, TrackerCheck, TrackerState } from '../src/production/engineClient'
import { flattenAlerts, focusState, matchesTrackerFilter, poTrackerRows, trackerCsvRows, worstState } from '../src/production/tracker'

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
})
