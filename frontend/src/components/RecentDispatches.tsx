import { Link } from 'react-router-dom'
import { useNotificationLog } from '../hooks/useLogs'
import { TYPE_LABELS } from '../lib/notificationTypes'
import { ChannelBadges } from './ChannelBadges'
import { Badge } from './ui'
import { Icon } from './icons'
import type { NotificationType } from '../lib/types'

const TYPE_TONES: Record<NotificationType, 'brand' | 'sky' | 'rose' | 'violet' | 'emerald' | 'amber' | 'neutral'> = {
  assigned: 'sky',
  daily_digest: 'neutral',
  task_reminder: 'brand',
  escalation: 'rose',
  mention: 'violet',
  progress_update: 'emerald',
  security: 'amber',
  revoked: 'rose',
}

export function RecentDispatches() {
  const { data, isLoading } = useNotificationLog({ limit: 6 })

  return (
    <div className="animate-rise overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-card">
      <div className="flex items-center gap-2 border-b border-stone-100 bg-stone-50/60 px-4 py-2.5">
        <span className="grid h-6 w-6 place-items-center rounded-lg bg-stone-900 text-white">
          <Icon name="inbox" size={13} />
        </span>
        <h2 className="text-sm font-semibold text-stone-900">Message dispatch</h2>
        <Link
          to="/admin/logs"
          className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline"
        >
          View logs <Icon name="arrowRight" size={11} />
        </Link>
      </div>
      <ul className="divide-y divide-stone-100">
        {isLoading && <li className="px-4 py-4 text-sm text-stone-500">Loading…</li>}
        {data?.length === 0 && <li className="px-4 py-4 text-sm text-stone-500">Nothing sent yet.</li>}
        {data?.map((n) => (
          <li key={n.id} className="flex items-center gap-3 px-4 py-2.5 transition hover:bg-stone-50/70">
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5">
                <span className="truncate text-sm font-medium text-stone-900">{n.title}</span>
                <Badge tone={TYPE_TONES[n.type] ?? 'neutral'}>{TYPE_LABELS[n.type]}</Badge>
              </span>
              <span className="mt-0.5 block truncate text-xs text-stone-500">
                {n.profiles?.email ?? 'unknown'} ·{' '}
                {new Date(n.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
              </span>
            </span>
            <ChannelBadges dispatch={n.dispatch} />
          </li>
        ))}
      </ul>
    </div>
  )
}
