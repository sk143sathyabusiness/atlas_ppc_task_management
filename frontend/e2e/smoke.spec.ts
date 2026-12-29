import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { existsSync, readFileSync } from 'node:fs'

// Prefer process env (CI/test shells); fall back to frontend/.env when present.
// The service key must be supplied via SUPABASE_SERVICE_KEY (never committed).
function envValue(key: string): string {
  const fromEnv = process.env[key]
  if (fromEnv) return fromEnv
  if (!existsSync('.env')) return ''
  const content = readFileSync('.env', 'utf8')
  const line = content.split(/\r?\n/).find((l) => l.startsWith(`${key}=`))
  return line ? line.slice(key.length + 1).trim() : ''
}

const url = envValue('VITE_SUPABASE_URL')
const anon = envValue('VITE_SUPABASE_ANON_KEY')
const service = process.env.SUPABASE_SERVICE_KEY
const projectRef = url ? new URL(url).hostname.split('.')[0] : ''

test.skip(!service || !url || !anon, 'SUPABASE_SERVICE_KEY and Supabase config not set')

test('login page renders the sign-in options', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveURL(/\/login/)
  await expect(page.getByLabel('Work email')).toBeVisible()
  await expect(page.getByLabel('Password')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Email me a magic link' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible()
  await page.getByRole('button', { name: 'Create account' }).first().click()
  await expect(page.getByRole('button', { name: 'Create account' }).last()).toBeVisible()
})

test('ppc can create a task, report progress and receive a notification', async ({ page }) => {
  const admin = createClient(url, service!, { auth: { persistSession: false } })
  // Auth signups are restricted to the company domain by the
  // enforce_atlas_email trigger; the service-role admin API still creates the
  // confirmed account directly.
  const email = `e2e-${Date.now()}@atlas.com`
  const taskTitle = `E2E task ${Date.now()}`
  let userId = ''
  let deptId = ''

  try {
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
    })
    expect(createErr).toBeNull()
    userId = created.user!.id

    const { error: roleErr } = await admin.from('profiles').update({ role: 'ppc', status: 'approved' }).eq('id', userId)
    expect(roleErr).toBeNull()

    const { data: dept, error: deptErr } = await admin
      .from('departments')
      .upsert({ name: 'E2E Cutting', code: `E2E${Date.now() % 100000}`, daily_capacity_units: 100 }, { onConflict: 'name' })
      .select()
      .single()
    expect(deptErr).toBeNull()
    deptId = dept!.id

    const { data: link, error: linkErr } = await admin.auth.admin.generateLink({ type: 'magiclink', email })
    expect(linkErr).toBeNull()
    const tokenHash = link!.properties.hashed_token

    const res = await fetch(`${url}/auth/v1/verify`, {
      method: 'POST',
      headers: { apikey: anon, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'magiclink', token_hash: tokenHash }),
    })
    const session = await res.json()
    await page.addInitScript(
      ([key, value]) => localStorage.setItem(key, value),
      [`sb-${projectRef}-auth-token`, JSON.stringify(session)] as [string, string],
    )

    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Production tasks' })).toBeVisible()

    // Dismiss the daily popup whenever it appears (it can pop up after the first task exists).
    const dismissPopup = async () => {
      const popupButton = page.getByRole('button', { name: 'Got it, start the day' })
      const appeared = await popupButton
        .waitFor({ state: 'visible', timeout: 3_000 })
        .then(() => true)
        .catch(() => false)
      if (appeared) {
        await popupButton.click()
        await expect(popupButton).toBeHidden()
      }
    }
    await dismissPopup()

    await page.getByRole('button', { name: 'New task' }).click()
    await page.getByLabel('Title').fill(taskTitle)
    await page.getByLabel('Quantity (units)').fill('100')
    await page.getByLabel('Department').selectOption({ label: 'E2E Cutting' })
    await page.getByLabel('Priority').selectOption('1')
    await page.getByRole('button', { name: 'Create task' }).click()

    await dismissPopup()
    await expect(page.getByRole('link', { name: taskTitle })).toBeVisible()
    await page.getByRole('link', { name: taskTitle }).click()
    await expect(page.getByText('0/100 (0%)')).toBeVisible()

    await page.getByPlaceholder('Units done now').fill('40')
    await page.getByRole('button', { name: 'Add progress' }).click()

    await expect(page.getByText('40/100 (40%)')).toBeVisible()

    const { data: task } = await admin.from('tasks').select('id, done').eq('title', taskTitle).single()
    expect(task!.done).toBe(40)

    // The creator receives a progress notification -> bell badge appears.
    await expect(page.getByRole('button', { name: /Notifications \(1 unread\)/ })).toBeVisible()
  } finally {
    await admin.from('tasks').delete().eq('title', taskTitle)
    if (deptId) await admin.from('departments').delete().eq('id', deptId)
    if (userId) await admin.auth.admin.deleteUser(userId)
  }
})

