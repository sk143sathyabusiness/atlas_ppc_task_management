import type { NotificationType } from './types'
import type { PpcState } from '../components/PpcFeedback'

// Maps a notification to the animated mascot state from the
// PPC_svg_animated_assests pack (the canonical animation source).
export function notificationVisual(type: NotificationType): PpcState {
  switch (type) {
    case 'assigned':
      return 'assigned'
    case 'daily_digest':
    case 'task_reminder':
      return 'reminder'
    case 'escalation':
      return 'escalated'
    case 'mention':
      return 'at-risk'
    case 'progress_update':
      return 'progress-saved'
    default:
      return 'in-progress'
  }
}

export function ppcAssetUrl(state: PpcState): string {
  const base = import.meta.env.BASE_URL
  return `${base.replace(/\/?$/, '/')}ppc-assets/${state}.svg`
}
