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
