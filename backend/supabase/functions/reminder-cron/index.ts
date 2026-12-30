import { adminClient } from '../_shared/supabase.ts'
import { notify, type NotifyInput } from '../_shared/notify.ts'
import { mapLimit } from '../_shared/concurrency.ts'
import { applyEmailBudget, remainingEmailBudget } from '../_shared/emailQuota.ts'
import { selectReminderRecipients } from '../_shared/reminder_recipients.ts'
import { isWorkday, todayInTz } from '../_shared/workday.ts'
import { json, isServiceRole } from '../_shared/http.ts'

const MAX_BATCH = 120

// Hourly reminder loop: on workdays, notifies department members and PPC
// about every incomplete task once per user per task per day, until the
// task's reported quantity is complete.
Deno.serve(async (req) => {
  if (!isServiceRole(req)) return json({ error: 'forbidden' }, 403, req)
  const admin = adminClient()
  const today = todayInTz()
  const todayKey = today.toISOString().slice(0, 10)

  const { data: cal } = await admin.from('working_calendar').select('date, is_workday')
  if (!isWorkday(today, cal ?? [])) return json({ skipped: 'not a workday' }, 200, req)

  const { data: tasks } = await admin
    .from('tasks')
    .select('id, title, quantity, done, department_id, priority, planned_end')
    .in('status', ['pending', 'in_progress'])
  if (!tasks?.length) return json({ reminders: 0 }, 200, req)

  const { data: profiles } = await admin.from('profiles').select('id, email, role, department_id').eq('status', 'approved')
  const { data: departments } = await admin.from('departments').select('id, code, name')
  const ppcDepartmentIds = new Set(
    (departments ?? [])
      .filter(
        (d: { id: string; code: string | null; name: string | null }) =>
          (d.code ?? '').toUpperCase() === 'PPC' || (d.name ?? '').toUpperCase() === 'PPC',
      )
      .map((d: { id: string }) => d.id),
  )
  const startOfDay = new Date(`${todayKey}T00:00:00+05:30`)
  const { data: sentToday } = await admin
    .from('notifications')
    .select('user_id, task_id')
    .eq('type', 'task_reminder')
    .gte('created_at', startOfDay.toISOString())
  const sent = new Set((sentToday ?? []).map((n: { user_id: string; task_id: string }) => `${n.user_id}:${n.task_id}`))

  const jobs: NotifyInput[] = []
  for (const task of tasks) {
    if (jobs.length >= MAX_BATCH) break
    const recipients = selectReminderRecipients(profiles ?? [], task.department_id, ppcDepartmentIds)
    for (const r of recipients) {
      if (jobs.length >= MAX_BATCH) break
      const key = `${r.id}:${task.id}`
      if (sent.has(key)) continue
      sent.add(key)
      jobs.push({
        user_id: r.id,
        type: 'task_reminder',
        task_id: task.id,
        title: `Reminder: ${task.title}`,
        body: `Still open: ${task.done}/${task.quantity}${task.planned_end ? ` - due ${task.planned_end}` : ''}. Report progress to stop reminders.`,
        email: r.email,
      })
    }
  }
  const budgetedJobs = applyEmailBudget(jobs, await remainingEmailBudget(admin))
  await mapLimit(budgetedJobs, 5, (job) => notify(admin, job))
  const reminders = jobs.length

  await admin
    .from('tasks')
    .update({ last_reminder_at: new Date().toISOString() })
    .in('id', tasks.map((t: { id: string }) => t.id))

  return json({ date: todayKey, reminders }, 200, req)
})
