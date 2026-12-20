import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMarkAllRead, useMarkRead, useNotifications } from '../hooks/useNotifications'
import { notificationVisual, ppcAssetUrl } from '../lib/ppcVisual'
import { TYPE_LABELS } from '../lib/notificationTypes'
import { Icon } from './icons'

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
        className={`relative rounded-lg p-2 transition ${open ? 'bg-stone-100 text-stone-900' : 'text-stone-600 hover:bg-stone-100'}`}
        aria-label={`Notifications${unread ? ` (${unread} unread)` : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <Icon name="bell" size={18} />
        {unread > 0 && (
          <span className="absolute right-0 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold text-white ring-2 ring-paper">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div
            role="dialog"
            aria-label="Notifications"
            className="animate-pop absolute right-0 z-20 mt-1.5 w-[22rem] overflow-hidden rounded-xl border border-stone-200 bg-white shadow-xl sm:w-96"
          >
            <div className="flex items-center gap-2 border-b border-stone-100 px-4 py-2.5">
              <span className="text-sm font-semibold text-stone-900">Notifications</span>
              {unread > 0 && (
                <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">{unread} new</span>
              )}
              {unread > 0 && (
                <button
                  type="button"
                  onClick={() => markAll.mutate()}
                  className="ml-auto text-xs font-medium text-brand-700 hover:underline"
                >
                  Mark all read
                </button>
              )}
            </div>

            <ul className="scroll-thin max-h-[22rem] divide-y divide-stone-100 overflow-y-auto">
              {notifications?.length === 0 && (
                <li className="px-4 py-10 text-center">
                  <Icon name="bell" size={22} className="mx-auto mb-2 text-stone-300" />
                  <p className="text-sm text-stone-500">Nothing yet.</p>
                </li>
              )}
              {notifications?.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => !n.read_at && markRead.mutate(n.id)}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-stone-50 ${
                      n.read_at ? 'opacity-60' : ''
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
                        {!n.read_at && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" />}
                      </span>
                      {n.body && <span className="mt-0.5 line-clamp-2 block text-xs leading-relaxed text-stone-600">{n.body}</span>}
                      <span className="mt-1 flex items-center gap-1.5 text-[11px] text-stone-400">
                        <span className="rounded bg-stone-100 px-1.5 py-px font-medium text-stone-500">{TYPE_LABELS[n.type]}</span>
                        <span className="tabular-nums">
                          {new Date(n.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                        </span>
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>

            <div className="border-t border-stone-100 bg-stone-50/60 px-4 py-2 text-center">
              <Link
                to="/notifications"
                onClick={() => setOpen(false)}
                className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline"
              >
                View all notifications <Icon name="arrowRight" size={11} />
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
