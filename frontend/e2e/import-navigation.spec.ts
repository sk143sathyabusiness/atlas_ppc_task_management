import { expect, test, type Page } from '@playwright/test'

const planner = { id: 'ppc', role: 'ppc', status: 'approved', email: 'planner@example.test', full_name: 'Test planner' }
const coreRoles = ['meeting', 'bom', 'master', 'plan'] as const
type CoreRole = (typeof coreRoles)[number]
type SourceState = {
  role: string
  source_kind: 'upload'
  location: null
  original_name: string | null
  last_synced: string | null
  last_error: null
  has_document: boolean
}

if (process.env.ATLAS_UI_URL) test.use({ baseURL: process.env.ATLAS_UI_URL })

function sourceState(role: CoreRole, ready: boolean): SourceState {
  return {
    role,
    source_kind: 'upload',
    location: null,
    original_name: ready ? `${role}.xlsx` : null,
    last_synced: ready ? new Date().toISOString() : null,
    last_error: null,
    has_document: ready,
  }
}

function sources(ready: Partial<Record<CoreRole, boolean>> = {}): Record<string, SourceState> {
  return Object.fromEntries(coreRoles.map((role) => [role, sourceState(role, !!ready[role])]))
}

test.beforeEach(async ({ page }) => {
  await page.route('**/auth/v1/**', route => route.fulfill({
    json: { user: planner, access_token: 'synthetic', refresh_token: 'synthetic', expires_in: 3600, token_type: 'bearer' },
  }))
  await page.route('**/rest/v1/**', route => {
    const req = route.request()
    const table = new URL(req.url()).pathname.split('/').pop()
    if (table === 'profiles') return route.fulfill({ json: req.headers().accept.includes('object') ? planner : [planner] })
    if (table === 'permissions') return route.fulfill({ json: [{ code: 'tasks.create', default_roles: ['ppc'] }] })
    return route.fulfill({ json: [] })
  })
  // Default engine responses keep page-level polling quiet. Tests override
  // these with their own scenarios (registered later, so they win).
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/sources/status' || path === '/api/sources/refresh') {
      return route.fulfill({ json: { sources: sources() } })
    }
    if (path === '/api/trims/articles') {
      return route.fulfill({ json: { articles: [], as_of: '2026-12-27', version: ['empty'] } })
    }
    if (path === '/api/trims/status') {
      return route.fulfill({ json: { version: ['empty'], as_of: '2026-12-27', data_available: true, error: null } })
    }
    if (path === '/api/trims/refresh') return route.fulfill({ json: { job_id: 'job' } })
    if (path === '/api/trims/receipts') return route.fulfill({ json: { receipts: [] } })
    if (path === '/api/trims/tracker/history') return route.fulfill({ json: { history: [], overrides: {} } })
    return route.fulfill({ json: [] })
  })
  await page.routeWebSocket('**/realtime/**', () => {})
})

async function signIn(page: Page, path: string) {
  await page.goto(path)
  await expect(page).toHaveURL(/\/login/)
  await page.locator('input[type=email]').fill(planner.email)
  await page.locator('input[type=password]').fill('synthetic-password')
  await page.locator('button[type=submit]').click()
  await expect(page).not.toHaveURL(/\/login/)
}

async function clickNav(page: Page, href: string, name?: string) {
  const link = page.locator(`a[href="${href}"]`).filter({ visible: true })
  if (name) await link.filter({ hasText: name }).first().click()
  else await link.first().click()
}

test('a refresh started by an upload updates article pages even when navigating away', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  const ready = sources({ meeting: true, bom: true, master: true, plan: true })
  let po = 'OLD-42'
  let resume!: () => void
  const blockedRefresh = new Promise<void>(resolve => { resume = resolve })
  const article = () => ({
    id: po, po, buyer: 'Atlas', article: 'Sheet', ordered: 25, packed: 8, cutting: 5, sewing: 4, checking: 3,
    warnings: [], pp: '2026-12-14', ex: '2027-01-01', ex_factory: '2027-01-01', bom_match: 'unique',
    master_match: 'unique', bom_rows: 2, coverage: { status: 'covered', groups: [] },
    discrepancy: { kind: 'ok', shortfall_qty: null },
  })
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    const snapshot = { version: [po, 'bom', 'master', 'plan'], as_of: '2026-12-27' }
    if (path === '/api/upload') return route.fulfill({ json: ready.meeting })
    if (path === '/api/sources/status' || path === '/api/sources/refresh') return route.fulfill({ json: { sources: ready } })
    if (path === '/api/trims/refresh') return route.fulfill({ json: { job_id: 'second' } })
    if (path === '/api/trims/status') {
      await blockedRefresh
      po = 'NEW-99'
      return route.fulfill({ json: { ...snapshot, version: [po, 'bom', 'master', 'plan'], data_available: true, error: null } })
    }
    if (path === '/api/trims/articles') return route.fulfill({ json: { ...snapshot, articles: [article()] } })
    if (path === '/api/trims/receipts') return route.fulfill({ json: { receipts: [] } })
    if (path === '/api/trims/tracker/history') return route.fulfill({ json: { history: [], overrides: {} } })
    return route.fulfill({ json: [] })
  })

  await signIn(page, '/import-plan')
  await expect(page.getByText('4/4 sources connected')).toBeVisible()
  const checking = page.waitForRequest(req => req.url().endsWith('/api/trims/status'))
  await page.locator('input[type=file]').first().setInputFiles({
    name: 'replacement.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('fixture'),
  })
  await checking
  await clickNav(page, '/reports', 'Reports')
  resume()

  await expect(page).toHaveURL(/\/reports$/)
  await expect(page.getByText(/NEW-99/).first()).toBeVisible({ timeout: 10_000 })
  await expect(page.getByText(/OLD-42/)).toHaveCount(0)

  const articlePages = [
    { link: 'View stages', path: '/stages' },
    { link: 'View reconciliation', path: '/warehouse' },
    { link: 'View packing', path: '/packing' },
    { link: 'View ageing', path: '/ageing' },
    { link: 'Open PO tracker', path: '/po-tracker' },
    { link: 'View trims', path: '/trims' },
  ]
  for (const { link, path } of articlePages) {
    await clickNav(page, '/import-plan', 'Import plan')
    await expect(page).toHaveURL(/\/import-plan$/)
    await page.getByRole('link', { name: link, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(path.replace('/', '\\/') + '$'))
    await expect(page.getByText(/NEW-99/).first()).toBeVisible({ timeout: 10_000 })
    await expect(page.getByText(/OLD-42/)).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  expect(errors).toEqual([])
})

async function expectFourFileImport(page: Page) {
  await expect(page).toHaveURL(/\/import-plan\/?$/, { timeout: 3000 })
  await expect(page.getByRole('heading', { name: 'Import Plan (4-File)' })).toBeVisible()
  await expect(page.locator('input[type=file]')).toHaveCount(4)
  await expect(page.getByRole('button', { name: 'Parse meeting file' })).toBeDisabled()
}

for (const width of [1280, 390]) {
  test(`Import plan runs the four-file upload workflow at ${width}px`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
    await page.setViewportSize({ width, height: 850 })

    const state = sources()
    let uploads = 0
    await page.route('**/api/**', route => {
      const path = new URL(route.request().url()).pathname
      if (path === '/api/upload') {
        const role = coreRoles[uploads++]
        state[role] = sourceState(role, true)
        return route.fulfill({ json: state[role] })
      }
      if (path === '/api/sources/status' || path === '/api/sources/refresh') {
        return route.fulfill({ json: { sources: state } })
      }
      if (path === '/api/trims/refresh') return route.fulfill({ json: { job_id: 'upload-job' } })
      if (path === '/api/trims/status') {
        return route.fulfill({ json: { version: ['v1', 'bom', 'master', 'plan'], as_of: '2026-12-27', data_available: true, error: null } })
      }
      if (path === '/api/trims/articles') {
        return route.fulfill({ json: { version: ['v1', 'bom', 'master', 'plan'], as_of: '2026-12-27', articles: [] } })
      }
      if (path === '/api/trims/receipts') return route.fulfill({ json: { receipts: [] } })
      if (path === '/api/trims/tracker/history') return route.fulfill({ json: { history: [], overrides: {} } })
      return route.fulfill({ json: [] })
    })

    await signIn(page, '/')
    if (width === 390) await page.getByRole('button', { name: 'Open navigation' }).click()
    await page.getByRole('link', { name: 'Import plan', exact: true }).click()
    await expectFourFileImport(page)
    await expect(page.getByText('0/4 sources connected')).toBeVisible()

    for (let index = 0; index < coreRoles.length; index++) {
      const uploaded = page.waitForResponse(res => res.url().endsWith('/api/upload') && res.request().method() === 'POST')
      await page.locator('input[type=file]').nth(index).setInputFiles({
        name: `${coreRoles[index]}.xlsx`, mimeType: 'application/octet-stream', buffer: Buffer.from('fixture'),
      })
      await uploaded
      await expect(page.getByRole('button', { name: 'Parse meeting file' })).toBeEnabled()
    }
    await expect(page.getByText('4/4 sources connected')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    expect(errors).toEqual([])
  })
}

test('signing in from a direct import-plan link returns to the four-file workflow', async ({ page }) => {
  await signIn(page, '/import-plan')
  await expectFourFileImport(page)
  await page.reload()
  await expectFourFileImport(page)
})

test('jumping to Import plan from the factory-only importer opens the four-file workflow', async ({ page }) => {
  await signIn(page, '/')
  await page.getByRole('link', { name: 'Factory plan only' }).click()
  await expect(page.getByRole('heading', { name: 'Import factory plan' })).toBeVisible()
  await page.keyboard.press('Control+k')
  await page.getByRole('dialog').getByRole('button', { name: /^Import plan/i }).click()
  await expectFourFileImport(page)
})
