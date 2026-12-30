import assert from 'node:assert/strict'
import { selectReminderRecipients } from './reminder_recipients.ts'

const profiles = [
  { id: 'dept-member', role: 'member', department_id: 'cutting' },
  { id: 'dept-hod', role: 'hod', department_id: 'cutting' },
  { id: 'ppc-role', role: 'ppc', department_id: 'ppc' },
  { id: 'ppc-admin', role: 'admin', department_id: 'ppc' },
  { id: 'ppc-manager', role: 'management', department_id: 'ppc' },
  { id: 'unassigned', role: 'master_admin', department_id: null },
]

Deno.test('uses department members and ppc role users when the department has users', () => {
  const ids = selectReminderRecipients(profiles, 'cutting', new Set(['ppc'])).map((p) => p.id)
  assert.deepEqual(ids.sort(), ['dept-hod', 'dept-member', 'ppc-role'])
})

Deno.test('falls back to approved PPC department users when department has none', () => {
  const ids = selectReminderRecipients(profiles, 'printing', new Set(['ppc'])).map((p) => p.id)
  assert.deepEqual(ids.sort(), ['ppc-admin', 'ppc-manager', 'ppc-role'])
})

Deno.test('does not include unassigned profiles in the PPC fallback', () => {
  const ids = selectReminderRecipients(profiles, 'printing', new Set(['ppc'])).map((p) => p.id)
  assert.equal(ids.includes('unassigned'), false)
})
