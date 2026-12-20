import type { CellValue } from './planImport'

/* ------------------------------------------------------------------
   Reads a factory plan workbook in the browser.
   SheetJS is loaded on demand so the ~1 MB parser never reaches the
   first paint of the dashboard.
------------------------------------------------------------------- */

export interface WorkbookSheet {
  name: string
  rows: CellValue[][]
}

interface XlsxModule {
  read: (data: ArrayBuffer, opts: Record<string, unknown>) => {
    SheetNames: string[]
    Sheets: Record<string, { '!ref'?: string } | undefined>
  }
  utils: {
    sheet_to_json: (sheet: unknown, opts: Record<string, unknown>) => unknown[][]
  }
}

async function loadXlsx(): Promise<XlsxModule> {
  const mod = (await import('xlsx')) as unknown as { default?: XlsxModule } & XlsxModule
  return (mod.default ?? mod) as XlsxModule
}

export const PLAN_FILE_EXTENSIONS = ['.xlsb', '.xlsx', '.xls', '.csv'] as const

/**
 * Factory workbooks declare huge ranges (over a million rows) even though
 * the plan sits in the first few hundred. Reading only the first rows keeps
 * the import snappy; anything beyond this is not a plan entry.
 */
export const MAX_PLAN_ROWS = 8000

export function isPlanFile(file: File): boolean {
  const name = file.name.toLowerCase()
  return PLAN_FILE_EXTENSIONS.some((ext) => name.endsWith(ext))
}

export async function readPlanFile(file: File): Promise<WorkbookSheet[]> {
  const XLSX = await loadXlsx()
  const buffer = await file.arrayBuffer()
  const wb = XLSX.read(buffer, {
    type: 'array',
    cellDates: false,
    cellFormula: false,
    cellStyles: false,
    cellHTML: false,
    bookVBA: false,
    sheetRows: MAX_PLAN_ROWS,
  })
  return wb.SheetNames.map((name) => {
    const sheet = wb.Sheets[name]
    if (!sheet || !sheet['!ref']) return { name, rows: [] }
    const rows = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      raw: true,
      defval: null,
      blankrows: false,
    })
    return { name, rows: rows as CellValue[][] }
  })
}
