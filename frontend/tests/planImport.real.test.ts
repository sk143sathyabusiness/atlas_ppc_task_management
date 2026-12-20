// Opt-in check against a real factory plan workbook:
//   PLAN_WORKBOOK="C:/path/to/OVER ALL FACTORY PLAN.xlsb" npx vitest run tests/planImport.real.test.ts
// Skipped when the variable is unset so the normal suite stays self-contained.
import { describe, expect, it } from 'vitest'
import XLSX from 'xlsx'
import { parseWorkbook, type CellValue } from '../src/lib/planImport'

const workbookPath = process.env.PLAN_WORKBOOK
const plannedToday = process.env.PLAN_TODAY ? new Date(`${process.env.PLAN_TODAY}T00:00:00`) : new Date(2026, 11, 14)

describe.skipIf(!workbookPath)('real factory plan workbook', () => {
  it('parses every sheet into de-duplicated plan lines', () => {
    const wb = XLSX.readFile(workbookPath!, { cellDates: false, sheetRows: 8000 })
    const sheets = wb.SheetNames.map((name) => {
      const ws = wb.Sheets[name]
      if (!ws || !ws['!ref']) return { name, rows: [] as CellValue[][] }
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false }) as CellValue[][]
      return { name, rows }
    })
    const plan = parseWorkbook(sheets, { today: plannedToday })

    console.log('\n=== PLAN IMPORT SUMMARY ===')
    for (const s of plan.sheets) {
      console.log(`${s.name}: ${s.lines.length} lines, ${s.skipped} skipped`)
      for (const l of s.lines.slice(0, 4)) {
        console.log(`   [${l.block}] "${l.title}" qty=${l.quantity} buyer=${l.buyer} order=${l.order} ${l.plannedStart}..${l.plannedEnd} p${l.priority} entries=${l.entries}`)
      }
    }
    console.log(`TOTAL lines=${plan.lines.length} skipped=${plan.skipped}`)
    const dupes = plan.lines.length - new Set(plan.lines.map((l) => l.key)).size
    console.log(`duplicate keys=${dupes}`)

    expect(plan.lines.length).toBeGreaterThan(100)
    expect(dupes).toBe(0)
    for (const l of plan.lines) {
      expect(l.quantity).toBeGreaterThan(0)
      expect(l.title.length).toBeGreaterThan(0)
      expect(l.plannedStart! <= l.plannedEnd!).toBe(true)
    }
  }, 600_000)
})
