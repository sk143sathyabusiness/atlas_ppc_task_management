import { describe, expect, it } from 'vitest'
import {
  alreadyOpenKeys,
  clampPlan,
  dedupeKey,
  detectBlocks,
  groupLinesByWeek,
  guessDepartment,
  parseSheet,
  parseWorkbook,
  priorityFor,
  spreadPriorities,
  taskTitleFor,
  toDateKey,
  toNumber,
  weekLabel,
  weekStartOf,
  type CellValue,
} from '../src/lib/planImport'

// A miniature sheet shaped like the factory plan: label row, header row,
// then one entry per day for two side-by-side lines.
const grid: CellValue[][] = [
  ['', 'LINE A', '', '', '', '', '', '', '', '', '', '', '', 'LINE B'],
  ['Date', 'HOA-YD', 'HOA-BUYER', 'HOA-ORDER', 'HOA-PRODUCT', 'HOA-QTY', 'HOA-DESIGN NAME', 'HOA-SAM', 'HOA-TARGET', 'HOB-YD', 'HOB-BUYER', 'HOB-ORDER', 'HOB-PRODUCT', 'HOB-QTY'],
  [46370, 'R', '777', '11971', 'APRON', 3156, 'ALL DESIGN', 8.35, 603.5, 'R', '234', '11972', 'NAPKIN', 3506],
  [46371, 'R', '777', '11971', 'APRON', 3156, 'ALL DESIGN', 8.35, 603.5, 'R', '234', '11972', 'NAPKIN', 3506],
  [46374, 'R', '777', '11949', 'BASKET', 827, 'KBAXLB', 6.89, 827, '', '', '', '', ''],
  [46375, '', 'CAPACITY FREE', '', '', '', '', '', '', '', '', '', '', ''],
]

describe('detectBlocks', () => {
  it('finds the header row and splits the sheet into line blocks', () => {
    const { headerRow, blocks } = detectBlocks(grid)
    expect(headerRow).toBe(1)
    expect(blocks).toHaveLength(2)
    expect(blocks[0].label).toBe('LINE A')
    expect(blocks[1].label).toBe('LINE B')
    expect(blocks[0].fields.buyer).toBe(2)
    expect(blocks[1].fields.product).toBe(12)
  })
})

describe('toDateKey', () => {
  it('converts Excel serials', () => {
    expect(toDateKey(46370)).toBe('2026-12-14')
    expect(toDateKey(46371)).toBe('2026-12-15')
  })

  it('passes through ISO dates and rejects junk', () => {
    expect(toDateKey('2026-12-14')).toBe('2026-12-14')
    expect(toDateKey('')).toBeNull()
    expect(toDateKey(0)).toBeNull()
  })
})

describe('toNumber', () => {
  it('reads plain numbers and ordered-minus-done strings', () => {
    expect(toNumber(3506)).toBe(3506)
    expect(toNumber('30000-22800')).toBe(30000)
    expect(toNumber('1,200')).toBe(1200)
    expect(toNumber('ALL')).toBeNull()
  })
})

describe('parseSheet', () => {
  const today = new Date(2026, 11, 14)
  const sheet = parseSheet('A5', grid, { today })

  it('collapses repeated daily rows into one task per order line', () => {
    expect(sheet.lines).toHaveLength(3)
    const apron = sheet.lines.find((l) => l.product === 'APRON')
    expect(apron).toBeDefined()
    expect(apron!.quantity).toBe(3156)
    expect(apron!.entries).toBe(2)
    expect(apron!.plannedStart).toBe('2026-12-14')
    expect(apron!.plannedEnd).toBe('2026-12-15')
    expect(apron!.title).toBe('APRON · ALL DESIGN')
    expect(apron!.styleRef).toBe('11971')
    expect(apron!.block).toBe('LINE A')
  })

  it('skips capacity rows and empty blocks', () => {
    expect(sheet.lines.some((l) => /CAPACITY/i.test(l.product))).toBe(false)
    expect(sheet.skipped).toBeGreaterThan(0)
  })

  it('derives priority from the deadline', () => {
    expect(priorityFor('2026-12-15', today)).toBe(1)
    expect(priorityFor('2026-12-20', today)).toBe(2)
    expect(priorityFor('2026-12-24', today)).toBe(3)
    expect(priorityFor(null, today)).toBe(4)
  })
})

describe('spreadPriorities', () => {
  const line = (key: string, plannedEnd: string | null) => ({ key, plannedEnd })

  it('spreads deadlines evenly from 1 to 5 across the whole plan', () => {
    const lines = Array.from({ length: 10 }, (_, i) => line(`l${i}`, `2027-01-${String(i + 1).padStart(2, '0')}`))
    const spread = spreadPriorities(lines)
    expect(lines.map((l) => spread.get(l.key))).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5])
  })

  it('gives tied deadlines one priority and leaves undated lines at the neutral default', () => {
    const lines = [
      line('late', '2026-08-08'),
      line('tie1', '2026-12-12'),
      line('tie2', '2026-12-12'),
      line('tie3', '2026-12-12'),
      line('next', '2026-12-19'),
      line('far', '2027-02-13'),
      line('none', null),
    ]
    const spread = spreadPriorities(lines)
    expect(spread.get('late')).toBe(1)
    expect(spread.get('tie1')).toBe(spread.get('tie2'))
    expect(spread.get('tie2')).toBe(spread.get('tie3'))
    expect(spread.get('next')!).toBeGreaterThanOrEqual(spread.get('tie3')!)
    expect(spread.get('far')).toBe(5)
    // Undated lines do not take the P5 slot away from the latest dated line.
    expect(spread.get('none')).toBe(4)
  })

  it('handles empty and single-line plans', () => {
    expect(spreadPriorities([]).size).toBe(0)
    expect(spreadPriorities([line('only', '2026-12-20')]).get('only')).toBe(1)
    expect(spreadPriorities([line('only', null)]).get('only')).toBe(4)
  })

  it('parseWorkbook ranks every sheet against the rest of the plan', () => {
    const plan = parseWorkbook([{ name: 'A5', rows: grid }], { today: new Date(2026, 11, 14) })
    // Three lines on one sheet: the two earliest share P1, the latest ranks last.
    const apron = plan.lines.find((l) => l.product === 'APRON')!
    const napkin = plan.lines.find((l) => l.product === 'NAPKIN')!
    const basket = plan.lines.find((l) => l.product === 'BASKET')!
    expect(apron.priority).toBe(1)
    expect(napkin.priority).toBe(1)
    expect(basket.priority).toBeGreaterThan(1)
  })
})

describe('parseWorkbook', () => {
  it('flattens every sheet and keeps the sheet name on each line', () => {
    const plan = parseWorkbook([{ name: 'A5', rows: grid }], { today: new Date(2026, 11, 14) })
    expect(plan.sheets).toHaveLength(1)
    expect(plan.lines).toHaveLength(3)
    expect(plan.lines.every((l) => l.sheet === 'A5')).toBe(true)
  })
})

describe('week grouping', () => {
  it('finds the Monday of a date', () => {
    expect(weekStartOf('2026-12-14')).toBe('2026-12-14') // Monday
    expect(weekStartOf('2026-12-20')).toBe('2026-12-14') // Sunday
    expect(weekStartOf('2026-12-15')).toBe('2026-12-14')
    expect(weekStartOf(null)).toBeNull()
  })

  it('labels a week from Monday to Sunday', () => {
    expect(weekLabel('2026-12-14')).toContain('Dec')
    expect(weekLabel('2026-12-14')).toContain('–')
  })

  it('groups lines by week and puts undated lines last', () => {
    const groups = groupLinesByWeek([
      { plannedStart: '2026-12-22', plannedEnd: '2026-12-22' },
      { plannedStart: null, plannedEnd: null },
      { plannedStart: '2026-12-14', plannedEnd: '2026-12-15' },
    ])
    expect(groups.map((g) => g.key)).toEqual(['2026-12-14', '2026-12-21', null])
    expect(groups[0].lines).toHaveLength(1)
  })
})

describe('guessDepartment', () => {
  const depts = [
    { id: 'cut', name: 'Cutting', code: 'CUT' },
    { id: 'stitch', name: 'Stitching', code: 'STI' },
    { id: 'quilt', name: 'Quilting', code: 'QLT' },
    { id: 'fill', name: 'Filling', code: 'FIL' },
  ]

  it('matches by stage name and by common sheet spelling', () => {
    expect(guessDepartment('Alpha stiching', depts)).toBe('stitch')
    expect(guessDepartment('QUILT', depts)).toBe('quilt')
    expect(guessDepartment('A5-FILLING', depts)).toBe('fill')
    expect(guessDepartment('wh to cutting sts', depts)).toBe('cut')
  })

  it('reads OSF PLAN as filling and returns null when nothing matches', () => {
    expect(guessDepartment('OSF PLAN', depts)).toBe('fill')
    expect(guessDepartment('HO', depts)).toBeNull()
    expect(guessDepartment('HO', [])).toBeNull()
  })
})

describe('clampPlan', () => {
  it('never creates a plan that starts in the past', () => {
    const line = parseSheet('A5', grid, { today: new Date(2026, 11, 14) }).lines[0]
    const plan = clampPlan(line, new Date(2026, 11, 20))
    expect(plan.planned_start).toBe('2026-12-20')
    expect(plan.planned_end >= plan.planned_start).toBe(true)
  })

  it('keeps a future window as it is', () => {
    const line = parseSheet('A5', grid, { today: new Date(2026, 11, 14) }).lines.find((l) => l.product === 'BASKET')!
    const plan = clampPlan(line, new Date(2026, 11, 14))
    expect(plan.planned_start).toBe('2026-12-18')
    expect(plan.planned_end).toBe('2026-12-18')
  })

  it('gives a past-due line a fresh five-workday window', () => {
    const line = parseSheet('A5', grid, { today: new Date(2026, 11, 14) }).lines[0]
    const plan = clampPlan(line, new Date(2026, 11, 21)) // Monday
    expect(plan.planned_start).toBe('2026-12-21')
    expect(plan.planned_end).toBe('2026-12-28') // five workdays after Monday
  })
})

describe('re-importing the same plan', () => {
  const lines = parseSheet('A5', grid, { today: new Date(2026, 11, 14) }).lines
  const apron = lines.find((l) => l.product === 'APRON')!
  const cutting = 'dept-cutting'

  it('titles are trimmed to the task title limit', () => {
    const long = { ...apron, title: 'X'.repeat(300) }
    const title = taskTitleFor(long)
    expect(title).toHaveLength(120)
    expect(title.endsWith('…')).toBe(true)
    expect(taskTitleFor(apron)).toBe(apron.title)
  })

  it('matches titles case- and whitespace-insensitively inside a department', () => {
    expect(dedupeKey('Apron ·  All Design', cutting)).toBe(dedupeKey('apron · all design', cutting))
    expect(dedupeKey('Apron', cutting)).not.toBe(dedupeKey('Apron', 'dept-other'))
  })

  it('untick lines whose task is already open in that department', () => {
    const open = [{ title: apron.title.toUpperCase(), department_id: cutting, status: 'in_progress' }]
    const keys = alreadyOpenKeys(lines, cutting, open)
    expect(keys.has(apron.key)).toBe(true)
    expect(keys.size).toBe(1)
  })

  it('ignores finished tasks, other departments and a missing department', () => {
    const done = [{ title: apron.title, department_id: cutting, status: 'completed' }]
    const cancelled = [{ title: apron.title, department_id: cutting, status: 'cancelled' }]
    expect(alreadyOpenKeys(lines, cutting, done).size).toBe(0)
    expect(alreadyOpenKeys(lines, cutting, cancelled).size).toBe(0)
    expect(alreadyOpenKeys(lines, cutting, [{ ...done[0], department_id: 'dept-other' }]).size).toBe(0)
    expect(alreadyOpenKeys(lines, '', done).size).toBe(0)
  })
})
