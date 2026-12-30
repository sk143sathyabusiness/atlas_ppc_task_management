import assert from 'node:assert/strict'
import { applyEmailBudget } from './emailQuota.ts'

Deno.test('applyEmailBudget keeps email for jobs inside the budget and skips the rest', () => {
  const jobs = [
    { email: 'a@example.com', title: 'one' },
    { email: 'b@example.com', title: 'two' },
    { email: 'c@example.com', title: 'three' },
  ]
  const limited = applyEmailBudget(jobs, 2)
  assert.deepEqual(limited.map((j) => j.email), ['a@example.com', 'b@example.com', null])
  assert.equal(limited[2].title, 'three')
})

Deno.test('applyEmailBudget skips all emails when budget is zero or negative', () => {
  const jobs = [{ email: 'a@example.com' }]
  assert.equal(applyEmailBudget(jobs, 0)[0].email, null)
  assert.equal(applyEmailBudget(jobs, -5)[0].email, null)
})
