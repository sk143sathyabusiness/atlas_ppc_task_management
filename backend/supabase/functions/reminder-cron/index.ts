import { adminClient } from '../_shared/supabase.ts'
import { notify } from '../_shared/notify.ts'
import { isWorkday, todayInTz } from '../_shared/workday.ts'
import { json, isServiceRole } from '../_shared/http.ts'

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
  const startOfDay = new Date(`${todayKey}T00:00:00+05:30`)
  const { data: sentToday } = await admin
    .from('notifications')
    .select('user_id, task_id')
    .eq('type', 'task_reminder')
    .gte('created_at', startOfDay.toISOString())
  const sent = new Set((sentToday ?? []).map((n: { user_id: string; task_id: string }) => `${n.user_id}:${n.task_id}`))

  let reminders = 0
  for (const task of tasks) {
    const recipients = (profiles ?? []).filter(
      (p: { role: string; department_id: string | null }) =>
        p.role === 'ppc' || p.department_id === task.department_id,
    )
    for (const r of recipients) {
      if (sent.has(`${r.id}:${task.id}`)) continue
      await notify(admin, {
        user_id: r.id,
        type: 'task_reminder',
        task_id: task.id,
        title: `Reminder: ${task.title}`,
        body: `Still open: ${task.done}/${task.quantity}${task.planned_end ? ` – due ${task.planned_end}` : ''}. Report progress to stop reminders.`,
        email: r.email,
      })
      reminders++
    }
  }

  await admin
    .from('tasks')
    .update({ last_reminder_at: new Date().toISOString() })
    .in('id', tasks.map((t: { id: string }) => t.id))

  return json({ date: todayKey, reminders }, 200, req)
})
