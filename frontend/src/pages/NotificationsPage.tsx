import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMarkAllRead, useMarkRead, useNotificationsPage } from '../hooks/useNotifications'
import type { NotificationType } from '../lib/types'
import { TYPE_LABELS, TYPE_ORDER } from '../lib/notificationTypes'
import { notificationVisual, ppcAssetUrl } from '../lib/ppcVisual'
import { Icon } from '../components/icons'
import { Badge, EmptyState, LoadingBlock, PageHeader } from '../components/ui'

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

  const unreadCount = notifications?.filter((n) => !n.read_at).length ?? 0

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        icon="bell"
        eyebrow="Inbox"
        title="Notifications"
        description="Everything the system sent you, across all alert types."
        actions={
          <button type="button" onClick={() => markAll.mutate()} className="btn btn-ghost btn-sm">
            <Icon name="checkCircle" size={13} /> Mark all read
          </button>
        }
      />

      <div className="mb-4 space-y-2">
        <div className="scroll-thin flex gap-1 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => pickType('all')}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
              type === 'all' ? 'bg-stone-900 text-white' : 'bg-white text-stone-600 ring-1 ring-stone-200 hover:bg-stone-100'
            }`}
          >
            All types
          </button>
          {TYPE_ORDER.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => pickType(t)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium transition ${
                type === t ? 'bg-stone-900 text-white' : 'bg-white text-stone-600 ring-1 ring-stone-200 hover:bg-stone-100'
              }`}
            >
              {TYPE_LABELS[t]}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleUnread}
            aria-pressed={unreadOnly}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
              unreadOnly ? 'bg-brand-500 text-white' : 'bg-white text-stone-600 ring-1 ring-stone-200 hover:bg-stone-100'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${unreadOnly ? 'bg-white' : 'bg-brand-500'}`} />
            Unread only
            {unreadCount > 0 && <span className="tabular-nums">({unreadCount})</span>}
          </button>
        </div>
      </div>

      {isLoading && <LoadingBlock rows={4} />}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          Could not load notifications: {error.message}
        </div>
      )}
      {notifications && notifications.length === 0 && (
        <EmptyState
          icon="bell"
          title={unreadOnly ? 'No unread notifications' : 'Nothing here yet'}
          description={unreadOnly ? 'You are all caught up.' : 'Alerts about tasks, reminders and mentions will appear here.'}
          art="/ppc-assets/all-clear.svg"
        />
      )}

      {notifications && notifications.length > 0 && (
        <div className="card overflow-hidden">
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
                      <span className="ml-auto shrink-0">
                        <Badge tone="neutral">{TYPE_LABELS[n.type]}</Badge>
                      </span>
                    </span>
                    {n.body && <span className="mt-0.5 block text-sm leading-relaxed text-stone-600">{n.body}</span>}
                    <span className="mt-1 flex items-center gap-2 text-[11px] tabular-nums text-stone-400">
                      {new Date(n.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                      {n.task_id && (
                        <span className="inline-flex items-center gap-0.5 font-medium text-brand-700">
                          View task <Icon name="arrowRight" size={10} />
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {notifications.length >= limit && (
            <div className="border-t border-stone-100 p-3 text-center">
              <button type="button" onClick={() => setLimit((l) => l + PAGE_SIZE)} className="btn btn-ghost btn-sm">
                Load more
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
