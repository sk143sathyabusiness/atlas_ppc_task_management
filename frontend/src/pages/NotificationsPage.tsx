import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMarkAllRead, useMarkRead, useNotificationsPage } from '../hooks/useNotifications'
import type { NotificationType } from '../lib/types'
import { notificationVisual, ppcAssetUrl } from '../lib/ppcVisual'
import { PpcFeedback } from '../components/PpcFeedback'

const TYPE_LABELS: Record<NotificationType, string> = {
  assigned: 'Assigned',
  daily_digest: 'Daily digest',
  task_reminder: 'Reminder',
  escalation: 'Escalation',
  mention: 'Mention',
  progress_update: 'Progress',
}

const TYPE_ORDER: NotificationType[] = [
  'assigned',
  'task_reminder',
  'escalation',
  'daily_digest',
  'mention',
  'progress_update',
]

const PAGE_SIZE = 50

export function NotificationsPage() {
  const navigate = useNavigate()
  const [type, setType] = useState<NotificationType | 'all'>('all')
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [limit, setLimit] = useState(PAGE_SIZE)
  const { data: notifications, isLoading, error } = useNotificationsPage({ type, unreadOnly, limit })
  const markRead = useMarkRead()
  const markAll = useMarkAllRead()

  function pickType(next: NotificationType | 'all') {
    setType(next)
    setLimit(PAGE_SIZE)
  }

  function toggleUnread() {
    setUnreadOnly((v) => !v)
    setLimit(PAGE_SIZE)
  }

  function openNotification(id: string, taskId: string | null, read: boolean) {
    if (!read) markRead.mutate(id)
    if (taskId) navigate(`/tasks/${taskId}`)
  }

  const chip = (active: boolean) =>
    `rounded-full px-3 py-1 text-xs font-medium transition ${
      active ? 'bg-stone-900 text-white' : 'bg-white text-stone-600 ring-1 ring-stone-200 hover:bg-stone-100'
    }`

  return (
    <div className="mx-auto max-w-3xl">
      <div className="animate-rise mb-4 overflow-hidden rounded-lg bg-gradient-to-r from-brand-500 via-brand-600 to-brand-800 p-5 text-white shadow-sm">
        <h1 className="text-xl font-semibold tracking-tight">Notifications</h1>
        <p className="mt-0.5 text-sm text-white/85">Everything the system sent you, across all alert types.</p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => pickType('all')} className={chip(type === 'all')}>
          All types
        </button>
        {TYPE_ORDER.map((t) => (
          <button key={t} type="button" onClick={() => pickType(t)} className={chip(type === t)}>
            {TYPE_LABELS[t]}
          </button>
        ))}
        <span className="mx-1 hidden h-4 w-px bg-stone-200 sm:block" />
        <button type="button" onClick={toggleUnread} className={chip(unreadOnly)} aria-pressed={unreadOnly}>
          Unread only
        </button>
        <button
          type="button"
          onClick={() => markAll.mutate()}
          className="ml-auto text-xs font-medium text-brand-700 hover:underline"
        >
          Mark all read
        </button>
      </div>

      {isLoading && <PpcFeedback state="loading" compact />}
      {error && <PpcFeedback state="error" compact message={`Could not load notifications: ${error.message}`} />}
      {notifications && notifications.length === 0 && <PpcFeedback state="all-clear" compact />}

      {notifications && notifications.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-stone-200 bg-white shadow-sm">
          <ul className="divide-y divide-stone-100">
            {notifications.map((n) => (
              <li key={n.id} className={n.read_at ? 'opacity-60' : ''}>
                <button
                  type="button"
                  onClick={() => openNotification(n.id, n.task_id, !!n.read_at)}
                  className="flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-stone-50"
                >
                  <img
                    src={ppcAssetUrl(notificationVisual(n.type))}
                    alt=""
                    width={32}
                    height={24}
                    className="mt-0.5 h-6 w-8 shrink-0 object-contain"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-stone-900">{n.title}</span>
                      {!n.read_at && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" aria-label="Unread" />}
                      <span className="ml-auto shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-500">
                        {TYPE_LABELS[n.type]}
                      </span>
                    </span>
                    {n.body && <span className="mt-0.5 block text-sm text-stone-600">{n.body}</span>}
                    <span className="mt-1 block text-xs tabular-nums text-stone-400">
                      {new Date(n.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                      {n.task_id && <span className="ml-2 text-brand-700">View task →</span>}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {notifications.length >= limit && (
            <div className="border-t border-stone-100 p-3 text-center">
              <button
                type="button"
                onClick={() => setLimit((l) => l + PAGE_SIZE)}
                className="rounded-lg border border-stone-300 bg-white px-4 py-1.5 text-sm font-medium text-stone-700 transition hover:bg-stone-50 active:scale-[0.98]"
              >
                Load more
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
