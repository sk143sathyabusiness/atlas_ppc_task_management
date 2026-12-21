import { Link, useNavigate } from 'react-router-dom'
import { useMarkAllRead, useMarkRead, useNotifications } from '../hooks/useNotifications'
import { TYPE_LABELS } from '../lib/notificationTypes'
import { notificationVisual, ppcAssetUrl } from '../lib/ppcVisual'
import type { AppNotification } from '../lib/types'
import { Icon } from './icons'

const VISIBLE = 5

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const mins = Math.max(0, Math.round((Date.now() - then) / 60_000))
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days}d ago`
  return new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short' })
}

/** The newest alerts, in the order the bell would show them. */
export function DashboardAlerts() {
  const { data, isLoading, error } = useNotifications()
  const markRead = useMarkRead()
  const markAll = useMarkAllRead()
  const navigate = useNavigate()

  const all = data ?? []
  const unread = all.filter((n) => !n.read_at).length
  const newest = all.slice(0, VISIBLE)

  function open(n: AppNotification) {
    if (!n.read_at) markRead.mutate(n.id)
    if (n.task_id) navigate(`/tasks/${n.task_id}`)
  }

  return (
    <section className="card animate-rise delay-2 flex flex-col overflow-hidden" aria-label="Recent alerts">
      <div className="flex items-center gap-2 border-b border-stone-100 px-4 py-2.5">
        <Icon name="bell" size={15} className="text-brand-600" />
        <h2 className="text-sm font-semibold text-stone-900">Recent alerts</h2>
        {unread > 0 && (
          <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-rose-700">
            {unread} new
          </span>
        )}
        {unread > 0 && (
          <button
            type="button"
            onClick={() => markAll.mutate()}
            className="ml-auto text-[11px] font-medium text-brand-700 hover:underline"
          >
            Mark all read
          </button>
        )}
      </div>

      {isLoading && (
        <div className="space-y-2 p-4">
          <div className="skeleton h-10 rounded-lg" />
          <div className="skeleton h-10 rounded-lg" />
          <div className="skeleton h-10 rounded-lg" />
        </div>
      )}

      {error && (
        <p className="flex items-center gap-1.5 px-4 py-4 text-xs text-rose-700">
          <Icon name="alert" size={14} /> Could not load alerts.
        </p>
      )}

      {!isLoading && !error && newest.length === 0 && (
        <div className="flex flex-1 flex-col items-center justify-center px-6 py-8 text-center">
          <img src={ppcAssetUrl('all-clear')} alt="" width={96} height={72} className="h-16 w-auto" />
          <p className="mt-1 text-sm font-medium text-stone-800">Nothing new</p>
          <p className="text-[11px] text-stone-500">Assignments, reminders and mentions will land here.</p>
        </div>
      )}

      {!isLoading && newest.length > 0 && (
        <ul className="divide-y divide-stone-100">
          {newest.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => open(n)}
                className={`flex w-full items-start gap-2.5 px-4 py-2.5 text-left transition hover:bg-stone-50 ${
                  n.read_at ? 'opacity-65' : ''
                }`}
              >
                <img
                  src={ppcAssetUrl(notificationVisual(n.type))}
                  alt=""
                  width={32}
                  height={24}
                  className="mt-0.5 h-6 w-8 shrink-0 object-contain"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-medium text-stone-900">{n.title}</span>
                    {!n.read_at && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" aria-label="Unread" />}
                  </span>
                  {n.body && <span className="mt-0.5 line-clamp-1 block text-xs text-stone-500">{n.body}</span>}
                  <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-stone-400">
                    <span className="rounded bg-stone-100 px-1.5 py-px font-medium text-stone-500">
                      {TYPE_LABELS[n.type]}
                    </span>
                    <span className="tabular-nums" title={new Date(n.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}>
                      {relativeTime(n.created_at)}
                    </span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-auto border-t border-stone-100 bg-stone-50/60 px-4 py-2 text-center">
        <Link to="/notifications" className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
          View all notifications <Icon name="arrowRight" size={11} />
        </Link>
      </div>
    </section>
  )
}
