import { expect, test } from '@playwright/test'

for (const width of [1440, 375]) {
  test(`assign from an article and review without losing the report at ${width}px`, async ({ page }, info) => {
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    await page.setViewportSize({ width, height: 900 })
    const planner = { id:'planner', email:'planner@example.test', status:'approved', role:'ppc', full_name:'PPC planner' }
    const staff = { id:'s1', name:'Ann', department:'cutting', factory:'F1', location:'L1', active:true, is_hod:false }
    const articles = ['Linen shirt', 'Cotton twill', 'Canvas tote'].map((article, i) => ({
      article, id:`a${i}`, buyer:'Marlin', po:`P-540${i}`, size:'M', colour:'Indigo', ordered:1200,
      cutting:950, sewing:760, checking:520, packed:280, goods_ready:120, shipped:80,
      discrepancy:{kind: i ? 'ok':'shortfall'}, ageing:{days:22,bucket:'15-30',ex_overdue:!i}, ex_factory:'2026-12-25',
    }))
    let task: Record<string,unknown> | undefined
    await page.route('**/auth/v1/**', route => route.fulfill({json:{user:planner, access_token:'synthetic', refresh_token:'synthetic', expires_in:3600, token_type:'bearer'}}))
    await page.routeWebSocket('**/realtime/**', () => {})
    await page.route('**/rest/v1/**', route => {
      const req = route.request()
      const table = new URL(req.url()).pathname.split('/').pop()
      if (table === 'profiles') return route.fulfill({json:req.headers().accept.includes('object') ? planner : [planner]})
      if (table === 'permissions') return route.fulfill({json:[{code:'tasks.create',default_roles:['ppc']}]})
      if (table === 'ppc_staff') return route.fulfill({json:[staff]})
      if (table === 'ppc_assignments') return route.fulfill({json:task ? [task] : []})
      if (table === 'ppc_upsert_assignment') {
        task = {...req.postDataJSON().cmd, id:'t1', status:'draft', assignee_id:staff.id, ppc_staff:{name:staff.name}, resolution_path:'employee'}
        return route.fulfill({json:'t1'})
      }
      if (table === 'ppc_release_assignment' && task && req.postDataJSON().p_id === task.id) {
        task.status = 'released'
        return route.fulfill({json:'t1'})
      }
      return route.fulfill({json:[]})
    })
    await page.route('**/api/sources/status', r => r.fulfill({json:{sources:{}}}))
    await page.route('**/api/trims/articles', r => r.fulfill({json:{articles, as_of:'2026-12-26', version:['1']}}))
    await page.goto('/reports')
    await page.locator('input[type=email]').fill(planner.email)
    await page.locator('input[type=password]').fill('synthetic-password')
    await page.locator('button[type=submit]').click()
    const search = page.getByRole('searchbox', {name:/buyer/i})
    await search.fill('P-5400')
    await page.getByRole('button',{name:'Create task for Linen shirt'}).click()
    const drawer = page.getByRole('dialog')
    await expect(drawer.getByText('Linen shirt')).toBeVisible()
    await drawer.getByLabel('Factory').fill('F1')
    await drawer.getByLabel('Location').fill('L1')
    await drawer.getByLabel('ETA',{exact:true}).fill('2026-12-30')
    await expect(drawer.getByText('Ann')).toBeVisible()
    await expect(drawer.evaluate(el => el.scrollWidth <= el.clientWidth)).resolves.toBeTruthy()
    await page.screenshot({path:info.outputPath('panel.png')})
    await drawer.getByRole('button',{name:'Save draft'}).click()
    await expect(drawer.getByText(/Draft saved/)).toBeVisible()
    expect(task).toMatchObject({article_id:'a0',eta:'2026-12-30',department:'cutting',status:'draft'})
    await page.keyboard.press('Escape')
    await page.getByRole('button',{name:/Review cutting draft/}).click()
    await drawer.getByRole('button',{name:'Release task'}).click()
    await expect(search).toHaveValue('P-5400')
    await expect(page.getByText('Task released.')).toBeVisible()
    await expect(page).toHaveURL(/\/reports$/)
    const download = page.waitForEvent('download')
    await page.getByRole('button',{name:'Export CSV'}).click()
    const stream = await (await download).createReadStream()
    let csv = ''
    for await (const chunk of stream) csv += chunk.toString()
    expect(csv).toContain('cutting: released, Ann, ETA 2026-12-30')
    expect(csv).not.toContain('Cotton twill')
    await search.fill('')
    await expect(page.evaluate(() => document.documentElement.scrollWidth)).resolves.toBeLessThanOrEqual(width)
    await page.screenshot({path:info.outputPath('report.png')})
    await page.getByRole('link',{name:'View tasks'}).click()
    await page.getByRole('button',{name:/^Released/}).click()
    await expect(page.getByText('Linen shirt')).toBeVisible()
    await expect(page.locator('time[datetime="2026-12-30"]')).toBeVisible()
    await page.screenshot({path:info.outputPath('tasks.png')})
    await page.getByRole('button',{name:'Create task',exact:true}).click()
    await expect(drawer.getByRole('searchbox')).toBeVisible()
    await drawer.getByRole('button',{name:/Close task panel/}).click()
    expect(errors).toEqual([])
  })
}
