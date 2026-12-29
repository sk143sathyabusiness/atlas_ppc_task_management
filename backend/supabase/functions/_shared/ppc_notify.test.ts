import assert from 'node:assert/strict'
import {
  buildSubject,
  parsePayload,
  ppcRecipients,
  recipientsFor,
  renderNotificationEmail,
  type ProfileRow,
} from './ppc_notify.ts'

Deno.test('parsePayload tolerates malformed or non-object bodies', () => {
  assert.deepEqual(parsePayload(null), {})
  assert.deepEqual(parsePayload('not json'), {})
  assert.deepEqual(parsePayload('[1,2]'), {})
  assert.deepEqual(parsePayload('{"article":"A1"}'), { article: 'A1' })
})

Deno.test('buildSubject strips control characters and bounds length', () => {
  const subject = buildSubject('Task released: buyer\r\nBcc: evil@example.com')
  assert.equal(subject.includes('\n'), false)
  assert.equal(subject.includes('\r'), false)
  assert.ok(subject.startsWith('Atlas Tasks: '))
  assert.ok(subject.length <= 193)
  assert.equal(buildSubject('   '), 'Atlas Tasks: PPC alert')
})

Deno.test('renderNotificationEmail renders task_released', () => {
  const email = renderNotificationEmail(
    { id: 'n1', event_key: 'task_released:a1', kind: 'task_released', body: null },
    {
      assignment_id: 'a1',
      buyer: 'H&M',
      po: 'PO-1',
      article: 'Tee',
      department: 'cutting',
      assignee_name: 'Ravi',
      eta: '2026-12-31',
      factory: 'Unit 2',
      location: 'Tirupur',
      note: 'Line 3',
    },
  )
  assert.equal(email.subject, 'Atlas Tasks: Task released: H&M / PO PO-1 / Tee')
  assert.match(email.text, /released to Ravi/)
  assert.match(email.text, /Department: cutting/)
  assert.match(email.text, /Factory \/ location: Unit 2 \/ Tirupur/)
  assert.match(email.text, /Note: Line 3/)
})

Deno.test('renderNotificationEmail renders ageing_breach with dates', () => {
  const email = renderNotificationEmail(
    { id: 'n2', event_key: 'ageing:A1:2026-W01', kind: 'ageing_breach', body: null },
    {
      article_id: 'A1',
      buyer: 'Zara',
      po: 'P9',
      article: 'Dress',
      bucket: '31+',
      ex_overdue: true,
      pp: '2026-11-01',
      ex_factory: '2026-12-10',
    },
  )
  assert.equal(email.subject, 'Atlas Tasks: Ageing alert: Zara / PO P9 / Dress')
  assert.match(email.text, /PP age bucket: 31\+/)
  assert.match(email.text, /Ex-factory overdue: yes/)
  assert.match(email.text, /PP date: 2026-11-01/)
  assert.match(email.text, /Ex-factory date: 2026-12-10/)
})

Deno.test('renderNotificationEmail renders packing_short', () => {
  const email = renderNotificationEmail(
    { id: 'n3', event_key: 'packing_short:A1', kind: 'packing_short', body: null },
    { article_id: 'A1', article: 'Shirt', readiness: 'short', ordered: 500, packed: 120, goods_ready: 80 },
  )
  assert.equal(email.subject, 'Atlas Tasks: Packing short: Shirt')
  assert.match(email.text, /Readiness: short/)
  assert.match(email.text, /Ordered: 500/)
  assert.match(email.text, /Packed: 120/)
  assert.match(email.text, /Goods ready: 80/)
})

Deno.test('renderNotificationEmail falls back when payload fields are missing', () => {
  const email = renderNotificationEmail(
    { id: 'n4', event_key: 'packing_short:X', kind: 'packing_short', body: null },
    {},
  )
  assert.equal(email.subject, 'Atlas Tasks: Packing short: packing_short:X')
  assert.match(email.text, /Readiness: short/)
})

Deno.test('ppcRecipients keeps only approved PPC roles with clean emails', () => {
  const profiles: ProfileRow[] = [
    { id: '1', email: 'PPC@atlas.com', role: 'ppc', status: 'approved' },
    { id: '2', email: 'ppc@atlas.com', role: 'admin', status: 'approved' },
    { id: '3', email: 'pending@atlas.com', role: 'ppc', status: 'pending' },
    { id: '4', email: 'worker@atlas.com', role: 'member', status: 'approved' },
    { id: '5', email: 'bad\r\n@atlas.com', role: 'ppc', status: 'approved' },
    { id: '6', email: null, role: 'management', status: 'approved' },
    { id: '7', email: 'mgmt@atlas.com', role: 'management', status: 'approved' },
    { id: '8', email: ' legacy@atlas.com ', role: 'master_admin' },
  ]
  assert.deepEqual(ppcRecipients(profiles), ['ppc@atlas.com', 'mgmt@atlas.com', 'legacy@atlas.com'])
})

Deno.test('recipientsFor sends task releases to the assignee and alerts to PPC', () => {
  assert.deepEqual(recipientsFor('task_released', ['ppc@atlas.com'], 'Lead@atlas.com'), ['lead@atlas.com'])
  assert.deepEqual(recipientsFor('task_released', ['ppc@atlas.com'], null), ['ppc@atlas.com'])
  assert.deepEqual(recipientsFor('task_released', ['ppc@atlas.com'], 'not-an-email'), ['ppc@atlas.com'])
  assert.deepEqual(recipientsFor('ageing_breach', ['ppc@atlas.com'], 'lead@atlas.com'), ['ppc@atlas.com'])
  assert.deepEqual(recipientsFor('packing_short', ['PPC@atlas.com', 'ppc@atlas.com'], null), ['ppc@atlas.com'])
})
