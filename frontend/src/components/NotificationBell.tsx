import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMarkAllRead, useMarkRead, useNotifications } from '../hooks/useNotifications'
import { notificationVisual, ppcAssetUrl } from '../lib/ppcVisual'

export function NotificationBell() {
  const { data: notifications } = useNotifications()
  const markRead = useMarkRead()
  const markAll = useMarkAllRead()
  const [open, setOpen] = useState(false)
  const unread = notifications?.filter((n) => !n.read_at).length ?? 0

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="relative rounded-lg p-2 text-stone-600 transition hover:bg-stone-100"
        aria-label={`Notifications${unread ? ` (${unread} unread)` : ''}`}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-96 overflow-hidden rounded-lg border border-stone-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-stone-200 px-4 py-2.5">
            <span className="text-sm font-semibold text-stone-900">Notifications</span>
            {unread > 0 && (
              <button type="button" onClick={() => markAll.mutate()} className="text-xs text-brand-700 hover:underline">
                Mark all read
              </button>
            )}
          </div>
          <ul className="max-h-96 divide-y divide-stone-100 overflow-y-auto">
            {notifications?.length === 0 && (
              <li className="px-4 py-8 text-center text-sm text-stone-500">Nothing yet.</li>
            )}
            {notifications?.map((n) => (
              <li key={n.id} className={`px-4 py-3 ${n.read_at ? 'opacity-60' : ''}`}>
                <button
                  type="button"
                  onClick={() => !n.read_at && markRead.mutate(n.id)}
                  className="flex w-full items-start gap-3 text-left"
                >
                  <img
                    src={ppcAssetUrl(notificationVisual(n.type))}
                    alt=""
                    width={32}
                    height={24}
                    className="mt-0.5 h-6 w-8 shrink-0 object-contain"
                  />
                  <span className="min-w-0">
                    <p className="text-sm font-medium text-stone-900">{n.title}</p>
                    {n.body && <p className="mt-0.5 truncate text-sm text-stone-600">{n.body}</p>}
                    <p className="mt-1 text-xs tabular-nums text-stone-400">
                      {new Date(n.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                    </p>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className="border-t border-stone-200 px-4 py-2 text-center">
            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="text-xs font-medium text-brand-700 hover:underline"
            >
              View all notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
