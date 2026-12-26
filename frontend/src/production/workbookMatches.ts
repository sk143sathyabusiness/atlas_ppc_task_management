import { norm, type Article } from './import'

const signature = (...fields: unknown[]) => JSON.stringify(fields.map(norm))

async function indexRows(file: File, sheets: string[], headers: number, key: (row: unknown[]) => string) {
  if (file.size > 25 * 1024 * 1024) throw Error('Maximum file size is 25 MB.')
  const { read, utils } = await import('xlsx')
  const book = read(await file.arrayBuffer(), { cellHTML: false, cellFormula: false, cellText: false })
  const index = new Map<string, number>()
  for (const name of sheets) {
    const sheet = book.Sheets[book.SheetNames.find(n => n.trim() === name) ?? '']
    if (!sheet?.['!ref']) throw Error(`Missing ${name} worksheet`)
    const range = utils.decode_range(sheet['!ref'])
    range.s.c = 0
    range.e.c = 15
    const rows = utils.sheet_to_json<unknown[]>(sheet, { header: 1, range, blankrows: false })
    for (const row of rows.slice(headers)) {
      const id = key(row)
      index.set(id, (index.get(id) ?? 0) + 1)
    }
  }
  return index
}

export async function matchBom(lines: Article[], file: File) {
  const index = await indexRows(file, ['BOM'], 2, r => signature(r[4], r[6], r[7], r[8], r[9], r[10], r[11], r[12]))
  return lines.map(a => {
    const count = index.get(signature(a.buyer, a.po, a.designNo, a.design, a.product, a.size, a.colour, a.ordered))
    return !count ? 'missing' : count === 1 ? 'unique' : 'ambiguous'
  })
}

export async function matchMaster(lines: Article[], file: File) {
  const index = await indexRows(file, ['Master', 'completed2'], 1, r => signature(r[6], r[7]))
  return lines.map(a => index.get(signature(a.buyer, a.po)) === 1 ? 'unique' : 'missing')
}
