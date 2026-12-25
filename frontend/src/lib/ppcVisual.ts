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
    case 'security':
    case 'revoked':
      return 'reminder'
    default:
      return 'in-progress'
  }
}

export function ppcAssetUrl(state: string): string {
  const base = import.meta.env.BASE_URL
  return `${base.replace(/\/?$/, '/')}ppc-assets/${state}.svg`
}

export type KpiState = 'open' | 'in-progress' | 'late' | 'completed'

// KPI cards use the "-zero" artwork when their count is zero.
export function kpiVisual(state: KpiState, value: number): string {
  return value === 0 ? `${state}-zero` : state
}

// Departments are named by the factory, so artwork is picked by keyword and
// anything unmatched keeps the 3-letter monogram tile.
const DEPT_ART: [RegExp, string][] = [
  [/cut/i, 'cutting'],
  [/stitch|sew|tailor|alpha/i, 'sewing'],
  [/check|quality|\bqc\b|inspect/i, 'checking'],
  [/pack|finish|dispatch/i, 'packing'],
  [/fabric|warehouse|\bwh\b|store/i, 'fabric'],
  // Production stages without dedicated art share the sewing illustration.
  [/quilt|fill|osf|hanger|print/i, 'sewing'],
]

/** Asset id for a department, or null so the caller keeps its monogram. */
export function departmentVisual(name: string, code = ''): string | null {
  const haystack = `${name} ${code}`
  for (const [pattern, asset] of DEPT_ART) {
    if (pattern.test(haystack)) return asset
  }
  return null
}
