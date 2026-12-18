import { createClient } from '@supabase/supabase-js'
import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'

function envFromFile(key) {
  const content = readFileSync('.env', 'utf8')
  const line = content.split(/\r?\n/).find((l) => l.startsWith(`${key}=`))
  if (!line) throw new Error(`${key} missing from .env`)
  return line.slice(key.length + 1).trim()
}

const url = envFromFile('VITE_SUPABASE_URL')
const anon = envFromFile('VITE_SUPABASE_ANON_KEY')
const service = process.env.SUPABASE_SERVICE_KEY
const projectRef = new URL(url).hostname.split('.')[0]
const admin = createClient(url, service, { auth: { persistSession: false } })
const ts = Date.now()
const created = []
let browser
const results = {}

async function makeUser(prefix, role) {
  const email = `${prefix}-${ts}@atlas-tasks.test`
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true })
  if (error) throw error
  created.push(data.user.id)
  await admin.from('profiles').update({ role, status: 'approved' }).eq('id', data.user.id)
  return { id: data.user.id, email }
}

async function signInAndPage(user) {
  const { data: link } = await admin.auth.admin.generateLink({ type: 'magiclink', email: user.email })
  const res = await fetch(`${url}/auth/v1/verify`, {
    method: 'POST',
    headers: { apikey: anon, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'magiclink', token_hash: link.properties.hashed_token }),
  })
  const session = await res.json()
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1100 } })).newPage()
  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key, value),
    [`sb-${projectRef}-auth-token`, JSON.stringify(session)],
  )
  return page
}

try {
  const { data: dept } = await admin
    .from('departments')
    .insert({ name: `Invite Dept ${ts}`, code: `ID${ts % 100000}`, daily_capacity_units: 10 })
    .select()
    .single()

  browser = await chromium.launch({ channel: 'chrome', headless: true })

  for (const role of ['ppc', 'admin']) {
    const user = await makeUser(role, role)
    const page = await signInAndPage(user)
    await page.goto(role === 'ppc' ? 'http://127.0.0.1:4173/people' : 'http://127.0.0.1:4173/admin/users')
    await page.waitForTimeout(2500)
    const popup = page.getByRole('button', { name: 'Got it, start the day' })
    if (await popup.isVisible().catch(() => false)) await popup.click()

    const email = `invited-${role}-${ts}@atlas-tasks.test`
    await page.locator('#invite-email').fill(email)
    const roleOptions = await page.locator('#invite-role option').allTextContents()
    await page.locator('#invite-role').selectOption({ index: 0 })
    await page.locator('#invite-dept').selectOption(dept.id)
    await page.getByRole('button', { name: 'Invite' }).click()
    await page.waitForTimeout(4000)

    const bodyText = await page.locator('body').innerText()
    const messageLine = bodyText.split('\n').find((l) => /invite|error|waiting|sent/i.test(l))
    const { data: invited } = await admin.from('profiles').select('role, status, department_id').eq('email', email).maybeSingle()
    results[role] = { roleOptions, messageLine, createdProfile: invited ?? null, inviteEmail: email }
  }
} finally {
  if (browser) await browser.close()
  for (const u of created) await admin.auth.admin.deleteUser(u)
  await admin.from('departments').delete().eq('name', `Invite Dept ${ts}`)
}
console.log(JSON.stringify(results, null, 2))
