import { Link } from 'react-router-dom'
import { useNotificationLog } from '../hooks/useLogs'
import { TYPE_LABELS } from '../lib/notificationTypes'
import { ChannelBadges } from './ChannelBadges'

export function RecentDispatches() {
  const { data, isLoading } = useNotificationLog({ limit: 6 })

  return (
    <div className="animate-rise animate-rise-2 overflow-hidden rounded-lg border border-stone-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-stone-200 px-4 py-2.5">
        <span className="text-sm font-semibold text-stone-900">Message dispatch</span>
        <Link to="/admin/logs" className="text-xs font-medium text-brand-700 hover:underline">
          View logs
        </Link>
      </div>
      <ul className="divide-y divide-stone-100">
        {isLoading && <li className="px-4 py-4 text-sm text-stone-500">Loading…</li>}
        {data?.length === 0 && <li className="px-4 py-4 text-sm text-stone-500">Nothing sent yet.</li>}
        {data?.map((n) => (
          <li key={n.id} className="flex items-center gap-3 px-4 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-stone-900">{n.title}</span>
              <span className="block truncate text-xs text-stone-500">
                {n.profiles?.email ?? 'unknown'} · {TYPE_LABELS[n.type]} ·{' '}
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
