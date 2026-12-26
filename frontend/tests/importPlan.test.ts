// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { identityKey, norm, readProduction, type Article } from '../src/production/import'
import { MAX_PLAN_ROWS, readPlanFile } from '../src/lib/planFile'
import { parseWorkbook } from '../src/lib/planImport'

const root = resolve('src/production/__fixtures__')
const files = ['OVER ALL MEETING FILE.xlsx', 'BOM WITH ARTICLE WISE DETAILS NEW1.xlsb',
  'Trims File Master1.xlsb', 'OVER ALL FACTORY PLAN.xlsb']
function fixture(index: number) {
  const name = files[index]
  return new File([new Uint8Array(readFileSync(resolve(root, name)))], name)
}

describe.skipIf(!files.some(name => existsSync(resolve(root, name))) && !process.env.PPC_REQUIRE_FIXTURES)('private PPC workbooks', () => {
  let lines: Article[]
  beforeAll(async () => {
    lines = (await readProduction(fixture(0))).lines
  }, 120000)

  it('reads all running articles without requiring a plan', () => {
    expect(lines).toHaveLength(3042)
  })

  it('classifies BOM matches by article', async () => {
    const { matchBom } = await import('../src/production/workbookMatches')
    expect(counts(await matchBom(lines, fixture(1)))).toEqual({ missing: 519, unique: 2370, ambiguous: 153 })
  }, 120000)

  it('checks both master sheets by buyer and order', async () => {
    const { matchMaster } = await import('../src/production/workbookMatches')
    expect(counts(await matchMaster(lines, fixture(2)))).toEqual({ missing: 122, unique: 2920 })
  }, 120000)

  it('loads a nonempty factory plan within the per-sheet cap', async () => {
    const sheets = await readPlanFile(fixture(3))
    expect(MAX_PLAN_ROWS).toBe(8000)
    for (const sheet of sheets) expect(sheet.rows.length).toBeLessThanOrEqual(MAX_PLAN_ROWS)
    expect(parseWorkbook(sheets, { today: new Date(2026, 11, 25) }).lines.length).toBeGreaterThan(0)
  }, 120000)
})

function counts(matches: string[]) {
  const result: Record<string, number> = {}
  for (const match of matches) result[match] = (result[match] ?? 0) + 1
  return result
}

describe('identity key', () => {
  it('uses buyer|po|designNo|design|article|size|colour|process normalized', () => {
    const a = {
      buyer: '  H&M ', po: 'PO-1', designNo: 'D1', design: 'Tree', article: 'A1',
      size: 'M', colour: 'Red', process: 'Cut', product: 'Tee',
    } as unknown as Article
    expect(identityKey(a)).toBe(['H&M', 'PO-1', 'D1', 'TREE', 'A1', 'M', 'RED', 'CUT'].map((v) => norm(v)).join('|'))
  })

  it('differs when article identity differs', () => {
    const base = { buyer: 'B', po: 'P', designNo: 'D', design: 'DN', article: 'A1', size: 'S', colour: 'C', process: 'CUT', product: 'X' } as unknown as Article
    const changed = { ...base, article: 'A2' } as Article
    expect(identityKey(base)).not.toBe(identityKey(changed))
  })
})
