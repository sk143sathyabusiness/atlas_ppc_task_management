import { supabase } from '../lib/supabase'

export type NotifyKind = 'task_released' | 'ageing_breach' | 'packing_short'

function isoWeek(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  const week = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7)
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

export function ageingEventKey(articleId: string, now = new Date()): string {
  return `ageing:${articleId}:${isoWeek(now)}`
}

export function packingShortEventKey(articleId: string): string {
  return `packing_short:${articleId}`
}

export function taskReleasedEventKey(taskId: string): string {
  return `task_released:${taskId}`
}

export async function notifyEvent(kind: NotifyKind, eventKey: string, payload: Record<string, unknown>) {
  // log-only/idempotent: record when DB table exists; never call external provider
  try {
    await supabase.from('ppc_notifications').upsert(
      { event_key: eventKey, kind, status: 'disabled', subject: kind, body: JSON.stringify(payload), recipient: null },
      { onConflict: 'event_key', ignoreDuplicates: true },
    )
  } catch {
    // no-op when table/provider unavailable
  }
  return { status: 'disabled' as const }
}
