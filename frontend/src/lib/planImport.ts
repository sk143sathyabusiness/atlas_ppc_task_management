import { addWorkdays, dateKey, type CalendarRow } from './workday'

/* ------------------------------------------------------------------
   Factory plan import
   ------------------------------------------------------------------
   Reads the "OVER ALL FACTORY PLAN" workbook shape: one sheet per
   production group, each sheet holding side-by-side line blocks
   (LINE A / LINE B / ... or BLOCK 1 / MC-RICHPIECE -1 ...). Every block
   repeats the same fields:

     YD · FDFP · Trims · Buyer · Order · Product · Qty ·
     Design name · SAM · Oprts · Prod/operator · Target

   A row is one plan entry for one order line on one day. The same order
   line repeats down the sheet as production advances, so entries are
   grouped back into one task per (sheet, block, order, product, design):
   quantity is the largest quantity seen, the planned window is the first
   and last plan date. Everything here is pure so it can be unit tested
   without a browser or a workbook.
------------------------------------------------------------------- */

export type CellValue = string | number | boolean | Date | null | undefined

export interface PlanLine {
  /** Stable key: sheet + block + order + product + design. */
  key: string
  sheet: string
  block: string
  buyer: string
  order: string
  product: string
  design: string
  quantity: number
  dailyTarget: number | null
  sam: number | null
  plannedStart: string | null
  plannedEnd: string | null
  priority: number
  title: string
  styleRef: string | null
  entries: number
}

export interface PlanSheet {
  name: string
  lines: PlanLine[]
  /** Rows that looked like data but had no usable quantity or product. */
  skipped: number
  /** True when the sheet has no quantity column at all (a status log, not a plan). */
  unsupported?: boolean
}

export interface ParsedPlan {
  sheets: PlanSheet[]
  lines: PlanLine[]
  skipped: number
}

export type PlanField =
  | 'date'
  | 'yd'
  | 'fdfp'
  | 'trims'
  | 'buyer'
  | 'order'
  | 'product'
  | 'qty'
  | 'design'
  | 'sam'
  | 'oprts'
  | 'target'

interface Block {
  label: string
  start: number
  end: number
  fields: Partial<Record<PlanField, number>>
}

const norm = (v: CellValue): string =>
  String(v ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')

const HEADER_HINTS = ['BUYER', 'QTY', 'DESIGN', 'ORDER', 'PRODUCT']

/** The header row is the first row near the top that repeats the block header. */
export function findHeaderRow(grid: CellValue[][]): number {
  const limit = Math.min(grid.length, 8)
  for (let r = 0; r < limit; r++) {
    const cells = (grid[r] ?? []).map(norm)
    const hits = HEADER_HINTS.filter((h) => cells.some((c) => c.includes(h))).length
    if (hits >= 4) return r
  }
  return -1
}

/** Columns whose header names a buyer - each block has exactly one. */
function buyerColumns(header: CellValue[]): number[] {
  const cols: number[] = []
  header.forEach((cell, c) => {
    const t = norm(cell)
    if (t.includes('BUYER') && !cols.includes(c)) cols.push(c)
  })
  return cols
}

function fieldFor(header: CellValue): PlanField | null {
  const t = norm(header)
  if (!t) return null
  if (t === 'DATE' || t.endsWith('DATE') || t.includes('SHIPMENT')) return 'date'
  if (t.includes('BUYER')) return 'buyer'
  if (t.includes('DESIGN')) return 'design'
  if (t.includes('PRODUCT')) return 'product'
  if (t.includes('ORDER') || t === 'PO' || t.endsWith('PO')) return 'order'
  if (t.includes('QTYINPCS') || t === 'QTY' || t === 'QTYS' || t.includes('ORDERQTY')) return 'qty'
  if (t.includes('QTY')) return 'qty'
  if (t.includes('TARGET')) return 'target'
  if (t.includes('SAM')) return 'sam'
  if (t === 'YD' || t.endsWith('YD')) return 'yd'
  if (t.includes('FDFP')) return 'fdfp'
  if (t.includes('TRIMS')) return 'trims'
  if (t.includes('OPRTS')) return 'oprts'
  return null
}

export function detectBlocks(grid: CellValue[][]): { headerRow: number; blocks: Block[] } {
  const headerRow = findHeaderRow(grid)
  if (headerRow < 0) return { headerRow, blocks: [] }
  const header = grid[headerRow] ?? []
  const starts = buyerColumns(header)
  if (starts.length === 0) return { headerRow, blocks: [] }
  const labelRow = headerRow > 0 ? grid[headerRow - 1] ?? [] : []

  const blocks = starts.map((start, i) => {
    const end = i + 1 < starts.length ? starts[i + 1] : Math.max(start + 12, header.length)
    const fields: Partial<Record<PlanField, number>> = {}
    for (let c = start; c < end && c < header.length; c++) {
      const f = fieldFor(header[c])
      if (f && fields[f] === undefined) fields[f] = c
    }
    // A "QTY IN MTRS" column must never win over "QTY IN PCS".
    if (fields.qty !== undefined && /MTR/i.test(String(header[fields.qty] ?? ''))) {
      for (let c = start; c < end && c < header.length; c++) {
        if (/QTY.*PCS|^QTY$/i.test(String(header[c] ?? '').trim())) {
          fields.qty = c
          break
        }
      }
    }
    // The block title sits above the header, usually a merged cell a column
    // or two left of the first buyer column. Look left first, then right.
    const floor = i === 0 ? 0 : starts[i - 1] + 1
    let label = ''
    for (let c = start; c >= floor; c--) {
      const text = String(labelRow[c] ?? '').trim()
      if (text) {
        label = text
        break
      }
    }
    if (!label) {
      for (let c = start; c < end && c < labelRow.length; c++) {
        const text = String(labelRow[c] ?? '').trim()
        if (text) {
          label = text
          break
        }
      }
    }
    return { label: label || `Block ${i + 1}`, start, end, fields }
  })
  return { headerRow, blocks }
}

/* ------------------------------------------------------------- values */

export function toNumber(value: CellValue): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string') return null
  // "30000-22800" means ordered minus already produced; the first number is the order.
  const match = value.replace(/,/g, '').match(/-?\d+(\.\d+)?/)
  if (!match) return null
  const n = Number(match[0])
  return Number.isFinite(n) ? n : null
}

export function toText(value: CellValue): string {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value).trim()
}

const UNIX_EPOCH_DAY = 25569 // 1970-01-01 in Excel serial days
const DAY_MS = 86_400_000

/** Excel serial (46370) or a date string -> YYYY-MM-DD. */
export function toDateKey(value: CellValue): string | null {
  if (value === null || value === undefined || value === '') return null
  if (value instanceof Date) return dateKey(value)
  if (typeof value === 'number') {
    if (value < 20_000 || value > 80_000) return null
    return new Date((Math.round(value) - UNIX_EPOCH_DAY) * DAY_MS).toISOString().slice(0, 10)
  }
  const text = String(value).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text
  const parsed = new Date(text)
  return Number.isNaN(parsed.getTime()) ? null : dateKey(parsed)
}

/** 1 = highest. Deadlines inside a week are pushed to the front of the queue. */
export function priorityFor(plannedEnd: string | null, today: Date): number {
  if (!plannedEnd) return 4
  const end = new Date(`${plannedEnd}T00:00:00`)
  const days = Math.round((end.getTime() - new Date(`${dateKey(today)}T00:00:00`).getTime()) / DAY_MS)
  if (days <= 3) return 1
  if (days <= 7) return 2
  if (days <= 14) return 3
  if (days <= 30) return 4
  return 5
}

/**
 * Priorities 1..5 spread across the dated lines of a whole plan by deadline rank.
 *
 * A factory plan runs for months, so counting days to the planned end puts
 * most lines in one bucket (everything past due becomes P1, everything far
 * out becomes P5). Ranking instead makes each priority a usable fifth of the
 * queue: the earliest fifth is P1, the latest is P5. Lines sharing a planned
 * end are one deadline and keep the same priority. Undated lines keep the
 * neutral P4 that `priorityFor(null)` gives them.
 */
export const UNDATED_PRIORITY = 4

export function spreadPriorities<T extends { key: string; plannedEnd: string | null }>(
  lines: T[],
): Map<string, number> {
  const out = new Map<string, number>()
  const dated = lines
    .filter((l) => l.plannedEnd)
    .sort((a, b) => a.plannedEnd!.localeCompare(b.plannedEnd!) || a.key.localeCompare(b.key))
  const n = dated.length
  let previousEnd: string | null = null
  let bucket = 1
  dated.forEach((line, i) => {
    if (line.plannedEnd !== previousEnd) {
      bucket = Math.min(5, 1 + Math.floor((5 * i) / n))
      previousEnd = line.plannedEnd
    }
    out.set(line.key, bucket)
  })
  for (const line of lines) if (!out.has(line.key)) out.set(line.key, UNDATED_PRIORITY)
  return out
}

/* ------------------------------------------------------------ parsing */

export interface ParseOptions {
  today?: Date
}

export function parseSheet(name: string, grid: CellValue[][], options: ParseOptions = {}): PlanSheet {
  const today = options.today ?? new Date()
  const { headerRow, blocks } = detectBlocks(grid)
  if (headerRow < 0 || blocks.length === 0) return { name, lines: [], skipped: 0 }

  // Sheets with no quantity column at all are status logs, not plans.
  const canQuantify = blocks.some((b) => b.fields.qty !== undefined)
  if (!canQuantify) return { name, lines: [], skipped: 0, unsupported: true }

  const groups = new Map<string, PlanLine>()
  let skipped = 0

  for (let r = headerRow + 1; r < grid.length; r++) {
    const row = grid[r] ?? []
    if (row.every((c) => toText(c) === '')) continue

    for (const block of blocks) {
      const get = (f: PlanField): CellValue => {
        const c = block.fields[f]
        return c === undefined ? null : row[c]
      }
      const product = toText(get('product'))
      const design = toText(get('design'))
      const order = toText(get('order'))
      const buyer = toText(get('buyer'))
      const quantity = toNumber(get('qty'))
      const day = toDateKey(get('date')) ?? toDateKey(row[0])

      const looksLikeTotal = /CAPACITY FREE|TOTAL/i.test(product) || /CAPACITY FREE/i.test(buyer)
      if (!product && !design && !looksLikeTotal) continue
      if (looksLikeTotal || !quantity || quantity <= 0) {
        skipped++
        continue
      }

      const key = [name, block.label, order, product, design].join('|')
      const target = toNumber(get('target'))
      const existing = groups.get(key)
      if (existing) {
        existing.quantity = Math.max(existing.quantity, quantity)
        existing.entries++
        if (day) {
          if (!existing.plannedStart || day < existing.plannedStart) existing.plannedStart = day
          if (!existing.plannedEnd || day > existing.plannedEnd) existing.plannedEnd = day
        }
        if (target && target > 0) existing.dailyTarget = Math.max(existing.dailyTarget ?? 0, target)
        continue
      }

      const sam = toNumber(get('sam'))
      const title = [product || design, product && design ? design : '']
        .filter(Boolean)
        .join(' · ')
        .replace(/\s+/g, ' ')
        .trim()

      groups.set(key, {
        key,
        sheet: name,
        block: block.label,
        buyer,
        order,
        product,
        design,
        quantity,
        dailyTarget: target && target > 0 ? target : null,
        sam: sam && sam > 0 ? sam : null,
        plannedStart: day,
        plannedEnd: day,
        priority: priorityFor(day, today),
        title: title || `${name} ${block.label}`,
        styleRef: order || null,
        entries: 1,
      })
    }
  }

  const lines = [...groups.values()].sort(
    (a, b) => (a.plannedEnd ?? '9999').localeCompare(b.plannedEnd ?? '9999') || a.title.localeCompare(b.title),
  )

  return { name, lines, skipped }
}

export function parseWorkbook(
  sheets: { name: string; rows: CellValue[][] }[],
  options: ParseOptions = {},
): ParsedPlan {
  const parsed = sheets.map((s) => parseSheet(s.name, s.rows, options))
  const lines = parsed.flatMap((s) => s.lines)
  // Priority is a property of the whole plan, not of one sheet: rank every
  // line against the rest so each bucket holds a real slice of the queue.
  const spread = spreadPriorities(lines)
  for (const line of lines) line.priority = spread.get(line.key) ?? line.priority
  return {
    sheets: parsed,
    lines,
    skipped: parsed.reduce((sum, s) => sum + s.skipped, 0),
  }
}

/* --------------------------------------------------- department guess */

export interface DeptLite {
  id: string
  name: string
  code: string
}

const SYNONYMS: Record<string, string[]> = {
  cutting: ['cut', 'cutting', 'wh to cutting', 'c28 floor'],
  stitching: ['stitch', 'stitching', 'stich', 'stiching', 'alpha stiching', 'sewing', 'tailoring'],
  quilting: ['quilt', 'quilting', 'quilted'],
  filling: ['filling', 'fill', 'osf', 'stuffing'],
  hanger: ['hanger', 'hanging', 'hangers'],
  printing: ['print', 'printing', 'screen'],
  packing: ['pack', 'packing', 'finishing'],
  ppc: ['ppc', 'planning'],
}

function tokens(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((t) => t.length > 1)
}

/** Best-effort department for a sheet, by name/code overlap and stage synonyms. */
export function guessDepartment(sheet: string, departments: DeptLite[]): string | null {
  if (departments.length === 0) return null
  const sheetTokens = tokens(sheet)
  const sheetText = sheet.toLowerCase()

  let best: { id: string; score: number } | null = null
  for (const dept of departments) {
    let score = 0
    const deptTokens = [...tokens(dept.name), ...tokens(dept.code)]
    for (const t of deptTokens) {
      if (t.length < 3) continue
      if (sheetText.includes(t)) score += 3
    }
    for (const [stage, aliases] of Object.entries(SYNONYMS)) {
      const sheetHitsStage = aliases.some((a) => sheetText.includes(a))
      const deptHitsStage = aliases.some((a) => deptTokens.includes(a)) || dept.name.toLowerCase().includes(stage)
      if (sheetHitsStage && deptHitsStage) score += 5
    }
    for (const t of sheetTokens) {
      if (deptTokens.includes(t)) score += 2
    }
    if (!best || score > best.score) best = { id: dept.id, score }
  }
  return best && best.score > 0 ? best.id : null
}

/* ------------------------------------------------------------- weeks */

/** Monday of the week for a YYYY-MM-DD date, as YYYY-MM-DD. Null for a missing date. */
export function weekStartOf(date: string | null): string | null {
  if (!date) return null
  const d = new Date(`${date}T00:00:00`)
  if (Number.isNaN(d.getTime())) return null
  const offset = (d.getDay() + 6) % 7 // Monday = 0
  d.setDate(d.getDate() - offset)
  return dateKey(d)
}

/** "14 Dec – 20 Dec" for a Monday week start key. */
export function weekLabel(startKey: string): string {
  const start = new Date(`${startKey}T00:00:00`)
  const end = new Date(start)
  end.setDate(end.getDate() + 6)
  const opts: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short' }
  return `${start.toLocaleDateString('en-IN', opts)} – ${end.toLocaleDateString('en-IN', opts)}`
}

/** Group lines by the week of their planned end (start if there is no end). Undated lines go last. */
export function groupLinesByWeek<T extends { plannedStart: string | null; plannedEnd: string | null }>(
  lines: T[],
): { key: string | null; lines: T[] }[] {
  const map = new Map<string, T[]>()
  for (const l of lines) {
    const k = weekStartOf(l.plannedEnd ?? l.plannedStart) ?? 'none'
    const arr = map.get(k)
    if (arr) arr.push(l)
    else map.set(k, [l])
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a === 'none' ? 1 : b === 'none' ? -1 : a.localeCompare(b)))
    .map(([k, ls]) => ({ key: k === 'none' ? null : k, lines: ls }))
}

/* ------------------------------------------------------------ planning */

/** The task title used for a plan line, kept inside the task title limit. */
export const TASK_TITLE_LIMIT = 120

export function taskTitleFor(line: PlanLine): string {
  return line.title.length > TASK_TITLE_LIMIT
    ? `${line.title.slice(0, TASK_TITLE_LIMIT - 1)}…`
    : line.title
}

/**
 * Identity of a piece of work inside a department: the same product/design
 * assigned to the same stage is the same task, even if the plan re-lists it.
 */
export function dedupeKey(title: string, departmentId: string): string {
  return `${departmentId}|${title.trim().toLowerCase().replace(/\s+/g, ' ')}`
}

/**
 * Lines that already exist as open tasks. Re-uploading the plan each morning
 * is normal, so those lines start excluded instead of being created twice.
 */
export function alreadyOpenKeys(
  lines: PlanLine[],
  departmentId: string,
  openTasks: { title: string; department_id: string; status?: string }[],
): Set<string> {
  const open = new Set<string>()
  for (const t of openTasks) {
    if (t.status === 'completed' || t.status === 'cancelled') continue
    open.add(dedupeKey(t.title, t.department_id))
  }
  const keys = new Set<string>()
  if (!departmentId) return keys
  for (const line of lines) {
    if (open.has(dedupeKey(taskTitleFor(line), departmentId))) keys.add(line.key)
  }
  return keys
}

/** Shift a planned window forward so nothing is created already overdue. */
export function clampPlan(
  line: PlanLine,
  today: Date,
  cal: CalendarRow[] = [],
): { planned_start: string; planned_end: string } {
  const todayKey = dateKey(today)
  const start = line.plannedStart && line.plannedStart >= todayKey ? line.plannedStart : todayKey
  let end = line.plannedEnd && line.plannedEnd >= start ? line.plannedEnd : null
  if (!end) end = dateKey(addWorkdays(today, 5, cal))
  return { planned_start: start, planned_end: end }
}
