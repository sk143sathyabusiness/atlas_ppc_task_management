import { adminClient } from '../_shared/supabase.ts'
import { json, isServiceRole } from '../_shared/http.ts'
import { sendEmail, smtpConfig } from '../_shared/email.ts'
import {
  parsePayload,
  ppcRecipients,
  recipientsFor,
  renderNotificationEmail,
  type PpcNotificationRow,
  type ProfileRow,
} from '../_shared/ppc_notify.ts'

const BATCH_LIMIT = 25

// Delivers queued PPC alert emails (task released, ageing breach, packing
// short). Invoked by pg_cron every 15 minutes with the service-role key.
Deno.serve(async (req) => {
  if (!isServiceRole(req)) return json({ error: 'forbidden' }, 403, req)
  if (!smtpConfig()) {
    return json({ skipped: 'email not configured', processed: 0, sent: 0, failed: 0 }, 200, req)
  }

  const admin = adminClient()
  const { data: claimed, error: claimError } = await admin.rpc('ppc_claim_notifications', { p_limit: BATCH_LIMIT })
  if (claimError) {
    console.error('ppc notification claim failed', { code: claimError.code, message: claimError.message })
    return json({ error: 'claim failed' }, 500, req)
  }
  const rows = (claimed ?? []) as PpcNotificationRow[]
  if (!rows.length) return json({ processed: 0, sent: 0, failed: 0 }, 200, req)

  const { data: profiles } = await admin.from('profiles').select('id,email,role,status').eq('status', 'approved')
  const ppc = ppcRecipients((profiles ?? []) as ProfileRow[])

  let sent = 0
  let failed = 0
  for (const row of rows) {
    let recipients: string[] = []
    try {
      const payload = parsePayload(row.body)
      let assigneeEmail: string | null = null
      if (row.kind === 'task_released' && typeof payload.assignment_id === 'string') {
        const { data: assignment } = await admin
          .from('ppc_assignments')
          .select('assignee_id')
          .eq('id', payload.assignment_id)
          .maybeSingle()
        if (assignment?.assignee_id) {
          const { data: staff } = await admin
            .from('ppc_staff')
            .select('profile_id')
            .eq('id', assignment.assignee_id)
            .maybeSingle()
          if (staff?.profile_id) {
            const { data: profile } = await admin
              .from('profiles')
              .select('email')
              .eq('id', staff.profile_id)
              .eq('status', 'approved')
              .maybeSingle()
            assigneeEmail = typeof profile?.email === 'string' ? profile.email : null
          }
        }
      }

      recipients = recipientsFor(row.kind, ppc, assigneeEmail)
      if (!recipients.length) throw new Error('No approved recipient email found')

      const email = renderNotificationEmail(row, payload)
      const result = await sendEmail({ to: recipients.join(', '), subject: email.subject, text: email.text })
      if (result !== 'sent') throw new Error('SMTP delivery failed')

      const { error } = await admin
        .from('ppc_notifications')
        .update({ status: 'sent', recipient: recipients.join(', '), sent_at: new Date().toISOString(), error: null })
        .eq('id', row.id)
      if (error) console.error('ppc notification mark-sent failed', { id: row.id, message: error.message })
      sent++
    } catch (err) {
      failed++
      const message = (err instanceof Error ? err.message : 'Delivery failed').slice(0, 500)
      const { error } = await admin
        .from('ppc_notifications')
        .update({
          status: 'failed',
          recipient: recipients.length ? recipients.join(', ') : null,
          error: message,
        })
        .eq('id', row.id)
      if (error) console.error('ppc notification mark-failed failed', { id: row.id, message: error.message })
    }
  }

  return json({ processed: rows.length, sent, failed }, 200, req)
})
