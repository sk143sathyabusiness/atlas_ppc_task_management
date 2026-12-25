import type { NotificationType } from './types'

export const TYPE_LABELS: Record<NotificationType, string> = {
  assigned: 'Assigned',
  daily_digest: 'Daily digest',
  task_reminder: 'Reminder',
  escalation: 'Escalation',
  mention: 'Mention',
  progress_update: 'Progress',
  security: 'Security',
  revoked: 'Revoked',
}

export const TYPE_ORDER: NotificationType[] = [
  'assigned',
  'task_reminder',
  'escalation',
  'daily_digest',
  'mention',
  'progress_update',
  'security',
  'revoked',
]
