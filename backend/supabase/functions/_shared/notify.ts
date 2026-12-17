import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { sendEmail } from './email.ts'
import { sendWhatsApp } from './whatsapp.ts'

export interface NotifyInput {
  user_id: string
  type: 'assigned' | 'daily_digest' | 'task_reminder' | 'escalation' | 'mention' | 'progress_update'
  title: string
  body?: string
  task_id?: string | null
  email?: string | null
  whatsapp?: string | null
}

// Inserts one in-app notification and dispatches the external channels,
// recording each channel outcome in the dispatch column.
export async function notify(admin: SupabaseClient, input: NotifyInput): Promise<void> {
  const dispatch: Record<string, string> = { in_app: 'delivered' }

  if (input.email) {
    dispatch.email = await sendEmail({
      to: input.email,
      subject: input.title,
      text: `${input.body ?? input.title}\n\n-- Atlas Tasks`,
    })
  } else {
    dispatch.email = 'skipped'
  }

  dispatch.whatsapp = input.whatsapp
    ? await sendWhatsApp(input.whatsapp, input.body ?? input.title)
    : 'skipped'

  const { error } = await admin.from('notifications').insert({
    user_id: input.user_id,
    type: input.type,
    task_id: input.task_id ?? null,
    title: input.title,
    body: input.body ?? null,
    dispatch,
  })
  if (error) console.error('notification insert failed', error)
}
