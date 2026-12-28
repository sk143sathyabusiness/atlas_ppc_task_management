import { expect, test, type Page } from '@playwright/test'

const planner = { id: 'ppc', role: 'ppc', status: 'approved', email: 'planner@example.test', full_name: 'Test planner' }

if (process.env.ATLAS_UI_URL) test.use({ baseURL: process.env.ATLAS_UI_URL })

test.beforeEach(async ({ page }) => {
  await page.route('**/auth/v1/**', route => route.fulfill({ json: {
    user: planner, access_token: 'synthetic', refresh_token: 'synthetic', expires_in: 3600, token_type: 'bearer',
  } }))
  await page.route('**/rest/v1/**', route => {
    const req = route.request()
    const table = new URL(req.url()).pathname.split('/').pop()
    if (table === 'profiles') return route.fulfill({ json: req.headers().accept.includes('object') ? planner : [planner] })
    if (table === 'permissions') return route.fulfill({ json: [{ code: 'tasks.create', default_roles: ['ppc'] }] })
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

test('replacing the plan updates the workspace even when navigating during refresh', async ({page}) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
  const sources = Object.fromEntries(['meeting','bom','master','plan'].map(role => [role, {
    role, source_kind: 'upload', original_name: `${role}.xlsx`, has_document: true, last_synced: new Date().toISOString(),
  }]))
  let po = 'OLD-42'
  let resume!: () => void
  const pending = new Promise<void>(resolve => { resume = resolve })
  await page.route('**/rest/v1/departments*', route => route.fulfill({ json: [{id:'d1', name:'Cutting', code:'CUT', daily_capacity_units:100, is_assignable:true}] }))
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname
    const snapshot = {version:[po,'bom','master','plan'], as_of:'2026-12-27'}
    if (path === '/api/upload') return route.fulfill({json:sources.meeting})
    if (path === '/api/sources/status') return route.fulfill({json:sources})
    if (path === '/api/trims/refresh') return route.fulfill({json:{job_id:'second'}})
    if (path === '/api/trims/status') {
      await pending
      po = 'NEW-99'
      return route.fulfill({json:{...snapshot,version:[po,'bom','master','plan'], data_available:true}})
    }
    if (path === '/api/trims/articles') return route.fulfill({json:{...snapshot,articles:[{
      id:po, po, buyer:'Atlas', article:'Sheet', ordered:25, packed:8, warnings:[], pp:'2026-12-14', ex:'2027-01-01',
    }]}})
    return route.fulfill({json:[]})
  })
  await signIn(page, '/import-plan')
  await expect(page.getByText('4/4 sources connected',{exact:false})).toBeVisible()
  const checking = page.waitForRequest('**/api/trims/status')
  await page.locator('input[type=file]').first().setInputFiles({ name:'replacement.xlsx', mimeType:'application/octet-stream', buffer:Buffer.from('fixture') })
  await checking
  await page.locator('a[href="/"]').filter({hasText:'Dashboard'}).first().click()
  resume()
  for (const path of ['/', '/production','/tasks','/insights','/reports','/import-plan']) {
    if (path !== '/') await page.locator(`a[href="${path}"]`).filter({visible:true}).first().click()
    await expect(page).toHaveURL(new RegExp(path+'$'))
    await expect(page.getByText(/NEW-99/).first()).toBeVisible({timeout:5000})
    await expect(page.getByText(/OLD-42/)).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await expect(page.getByRole('button',{name:'Save all'})).toBeEnabled()
  expect(errors).toEqual([])
})

async function expectFourFileImport(page: Page) {
  await expect(page).toHaveURL(/\/import-plan\/?$/, { timeout: 3000 })
  await expect(page.locator('input[type=file]')).toHaveCount(4)
  await expect(page.getByRole('button', { name: 'Upload all 4 files first' })).toBeDisabled()
}

for (const width of [1280, 390]) {
  test(`Import plan opens the four-file workflow at ${width}px`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
    await page.setViewportSize({ width, height: 850 })
    await signIn(page, '/')
    if (width === 390) await page.getByRole('button', { name: 'Open navigation' }).click()
    await page.getByRole('link', { name: 'Import plan', exact: true }).click()
    await expectFourFileImport(page)
    for (const name of ['meeting file', 'factory plan', 'trims file', 'release file']) {
      await expect(page.getByRole('button', { name: 'Upload all 4 files first' })).toBeDisabled()
      const chooser = page.waitForEvent('filechooser')
      await page.getByRole('button', { name: `Choose ${name}` }).click()
      await (await chooser).setFiles({ name: `${name}.xlsx`, mimeType: 'application/octet-stream', buffer: Buffer.from('fixture') })
    }
    await expect(page.getByRole('button', { name: 'Calculate tasks from 4 files' })).toBeEnabled()
    await page.getByTitle('Remove', { exact: true }).first().click()
    await expectFourFileImport(page)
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
