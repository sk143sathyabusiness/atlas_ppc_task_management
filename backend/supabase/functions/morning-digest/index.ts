import { adminClient } from '../_shared/supabase.ts'
import { notify, type NotifyInput } from '../_shared/notify.ts'
import { mapLimit } from '../_shared/concurrency.ts'
import { applyEmailBudget, remainingEmailBudget } from '../_shared/emailQuota.ts'
import { isWorkday, todayInTz } from '../_shared/workday.ts'
import { json, isServiceRole } from '../_shared/http.ts'

// Sends the morning digest on workdays (scheduled via cron in supabase/config.toml).
Deno.serve(async (req) => {
  if (!isServiceRole(req)) return json({ error: 'forbidden' }, 403, req)
  const admin = adminClient()
  const today = todayInTz()

  const { data: cal } = await admin.from('working_calendar').select('date, is_workday')
  if (!isWorkday(today, cal ?? [])) {
    return json({ skipped: 'not a workday' }, 200, req)
  }

  const { data: tasks } = await admin
    .from('tasks')
    .select('id, title, quantity, done, department_id, priority, planned_end, status, departments(name)')
    .in('status', ['pending', 'in_progress'])

  const { data: profiles } = await admin.from('profiles').select('id, email, role, department_id').eq('status', 'approved')

  const startOfDay = new Date(`${today.toISOString().slice(0, 10)}T00:00:00+05:30`)
  const { data: sentToday } = await admin
    .from('notifications')
    .select('user_id')
    .eq('type', 'daily_digest')
    .gte('created_at', startOfDay.toISOString())
  const alreadySent = new Set((sentToday ?? []).map((n: { user_id: string }) => n.user_id))

  const jobs: NotifyInput[] = []
  for (const profile of profiles ?? []) {
    if (alreadySent.has(profile.id)) continue

    const mine = (tasks ?? []).filter((t: { department_id: string }) =>
      profile.role === 'ppc' || profile.role === 'management' || t.department_id === profile.department_id,
    )
    if (mine.length === 0) continue

    const lines = mine
      .slice(0, 30)
      .map(
        (t: { title: string; done: number; quantity: number; planned_end: string | null }) =>
          `• ${t.title} (${t.done}/${t.quantity})${t.planned_end ? ` – due ${t.planned_end}` : ''}`,
      )
      .join('\n')

    jobs.push({
      user_id: profile.id,
      type: 'daily_digest',
      title: `Morning digest: ${mine.length} open task${mine.length === 1 ? '' : 's'}`,
      body: lines,
      email: profile.email,
    })
  }

  const budgetedJobs = applyEmailBudget(jobs, await remainingEmailBudget(admin))
  await mapLimit(budgetedJobs, 5, (job) => notify(admin, job))
  return json({ date: today.toISOString().slice(0, 10), digests_sent: jobs.length }, 200, req)
})
