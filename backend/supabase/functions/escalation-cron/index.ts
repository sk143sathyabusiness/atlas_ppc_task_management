import { adminClient } from '../_shared/supabase.ts'
import { notify, type NotifyInput } from '../_shared/notify.ts'
import { mapLimit } from '../_shared/concurrency.ts'
import { applyEmailBudget, remainingEmailBudget } from '../_shared/emailQuota.ts'
import { isWorkday, todayInTz, workdaysBetween } from '../_shared/workday.ts'
import { json, isServiceRole } from '../_shared/http.ts'

const MAX_BATCH = 120

interface Rule {
  id: string
  name: string
  rule_type: 'overdue' | 'no_progress' | 'behind_plan'
  delay_workdays: number
  notify_role: string
  notify_creator: boolean
}

// Plan-aware escalation on workdays: overdue, stalled, or behind-plan tasks
// notify the PPC creator and the configured role, once per rule per task per day.
Deno.serve(async (req) => {
  if (!isServiceRole(req)) return json({ error: 'forbidden' }, 403, req)
  const admin = adminClient()
  const today = todayInTz()
  const todayKey = today.toISOString().slice(0, 10)

  const { data: cal } = await admin.from('working_calendar').select('date, is_workday')
  if (!isWorkday(today, cal ?? [])) return json({ skipped: 'not a workday' }, 200, req)

  const { data: rules } = await admin.from('escalation_rules').select('*').eq('enabled', true)
  const { data: tasks } = await admin
    .from('tasks')
    .select('id, title, quantity, done, planned_start, planned_end, created_by, status')
    .in('status', ['pending', 'in_progress'])
  if (!tasks?.length || !rules?.length) return json({ escalations: 0 }, 200, req)

  const { data: profiles } = await admin.from('profiles').select('id, email, role').eq('status', 'approved')
  const byId = new Map((profiles ?? []).map((p: { id: string; email: string; role: string }) => [p.id, p]))

  const { data: progress } = await admin
    .from('task_progress')
    .select('task_id, created_at')
    .order('created_at', { ascending: false })
  const lastProgress = new Map<string, string>()
  for (const p of progress ?? []) {
    if (!lastProgress.has(p.task_id)) lastProgress.set(p.task_id, p.created_at)
  }

  const startOfDay = new Date(`${todayKey}T00:00:00+05:30`)
  const { data: sentToday } = await admin
    .from('notifications')
    .select('task_id, title')
    .eq('type', 'escalation')
    .gte('created_at', startOfDay.toISOString())
  const sent = new Set((sentToday ?? []).map((n: { task_id: string; title: string }) => `${n.task_id}:${n.title}`))

  const jobs: NotifyInput[] = []
  for (const rule of rules as Rule[]) {
    for (const task of tasks) {
      let hit = false
      let reason = ''

      if (rule.rule_type === 'overdue' && task.planned_end) {
        const end = new Date(`${task.planned_end}T00:00:00`)
        hit = workdaysBetween(end, today, cal ?? []) > rule.delay_workdays
        reason = `overdue since ${task.planned_end}`
      } else if (rule.rule_type === 'no_progress') {
        const last = lastProgress.get(task.id)
        const since = last ? new Date(last) : new Date()
        hit = !last || workdaysBetween(since, today, cal ?? []) >= rule.delay_workdays
        reason = last ? `no progress since ${last.slice(0, 10)}` : 'no progress reported yet'
      } else if (rule.rule_type === 'behind_plan' && task.planned_start && task.planned_end) {
        const start = new Date(`${task.planned_start}T00:00:00`)
        const end = new Date(`${task.planned_end}T00:00:00`)
        const total = workdaysBetween(start, end, cal ?? [])
        const elapsed = workdaysBetween(start, today, cal ?? [])
        if (total > 0 && elapsed > rule.delay_workdays && today <= end) {
          const expected = Math.round((task.quantity * elapsed) / total)
          hit = task.done < expected
          reason = `behind plan rate: ${task.done}/${task.quantity} done, expected ~${expected} by today`
        }
      }

      if (!hit) continue
      const title = `Escalation: ${rule.name}`
      const key = `${task.id}:${title}`
      if (sent.has(key)) continue

      const recipients = new Set<string>()
      if (rule.notify_creator) recipients.add(task.created_by)
      for (const p of profiles ?? []) if (p.role === rule.notify_role) recipients.add(p.id)
      if (!recipients.size) continue
      // Keep all recipients of one task/rule together so daily dedup cannot
      // skip someone when a batch boundary falls mid-task.
      if (jobs.length + recipients.size > MAX_BATCH) continue
      sent.add(key)

      for (const id of recipients) {
        const p = byId.get(id)
        jobs.push({
          user_id: id,
          type: 'escalation',
          task_id: task.id,
          title,
          body: `"${task.title}" (${task.done}/${task.quantity}) - ${reason}`,
          email: p?.email ?? null,
        })
      }
    }
  }

  const budgetedJobs = applyEmailBudget(jobs, await remainingEmailBudget(admin))
  await mapLimit(budgetedJobs, 5, (job) => notify(admin, job))
  return json({ date: todayKey, escalations: jobs.length }, 200, req)
})
