import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuditLog, useNotificationLog, type ChannelFilter } from '../../hooks/useLogs'
import { useDepartments } from '../../hooks/useDepartments'
import type { AuditLogRow, NotificationType } from '../../lib/types'
import { TYPE_LABELS, TYPE_ORDER } from '../../lib/notificationTypes'
import { ROLE_BADGES, ROLE_LABELS } from '../../lib/roles'
import { notificationVisual, ppcAssetUrl } from '../../lib/ppcVisual'
import { ChannelBadges } from '../../components/ChannelBadges'
import { PpcFeedback } from '../../components/PpcFeedback'

const PAGE = 50

const CHANNEL_OPTIONS: { value: ChannelFilter; label: string }[] = [
  { value: 'all', label: 'All channels' },
  { value: 'in_app', label: 'In-app' },
  { value: 'email_sent', label: 'Email sent' },
  { value: 'email_failed', label: 'Email failed' },
  { value: 'email_skipped', label: 'Email skipped' },
  { value: 'whatsapp', label: 'WhatsApp sent' },
]

const ENTITY_OPTIONS = ['all', 'departments', 'profiles', 'tasks', 'auth_user', 'user_permission'] as const

const ACTION_STYLES: Record<string, string> = {
  insert: 'bg-emerald-100 text-emerald-800',
  update: 'bg-amber-100 text-amber-800',
  delete: 'bg-red-100 text-red-700',
  grant: 'bg-sky-100 text-sky-800',
  revoke: 'bg-stone-200 text-stone-700',
  password_changed: 'bg-violet-100 text-violet-800',
}

const ACTION_LABELS: Record<string, string> = {
  insert: 'created',
  update: 'updated',
  delete: 'deleted',
  grant: 'granted',
  revoke: 'revoked',
  password_changed: 'password',
}

function valueText(v: unknown): string {
  if (v === null || v === undefined) return '∅'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

function auditLine(row: AuditLogRow): string {
  const details = row.details as { new?: Record<string, unknown>; old?: Record<string, unknown>; account?: string; changed_by?: string; permission?: string; target_user?: string }
  if (row.action === 'password_changed') {
    return `changed the password of ${details.account ?? 'an account'} (by ${details.changed_by ?? 'administrator'})`
  }
  if (row.action === 'grant' || row.action === 'revoke') {
    return `${row.action} "${details.permission ?? '?'}"`
  }
  const entity = row.entity === 'profiles' ? 'user' : row.entity.replace(/s$/, '')
  if (row.action === 'insert') {
    const n = details.new ?? {}
    const name = (n.name as string) || (n.email as string) || (n.title as string)
    return `added ${entity}${name ? ` "${name}"` : ''}`
  }
  if (row.action === 'delete') {
    const o = details.old ?? {}
    const name = (o.name as string) || (o.email as string) || (o.title as string)
    return `removed ${entity}${name ? ` "${name}"` : ''}`
  }
  const changed: string[] = []
  if (details.old && details.new) {
    for (const key of Object.keys(details.new)) {
      if (key === 'updated_at') continue
      if (JSON.stringify(details.old[key]) !== JSON.stringify(details.new[key])) changed.push(key)
    }
  }
  const what = changed
    .slice(0, 3)
    .map((k) => `${k}: ${valueText(details.old?.[k])} → ${valueText(details.new?.[k])}`)
    .join(', ')
  return `updated ${entity}${changed.length ? ` (${what}${changed.length > 3 ? ', …' : ''})` : ''}`
}

const chip = (active: boolean) =>
  `rounded-full px-3 py-1 text-xs font-medium transition ${
    active ? 'bg-stone-900 text-white' : 'bg-white text-stone-600 ring-1 ring-stone-200 hover:bg-stone-100'
  }`

export function LogsPage() {
  const [tab, setTab] = useState<'notifications' | 'audit'>('notifications')

  const [type, setType] = useState<NotificationType | 'all'>('all')
  const [channel, setChannel] = useState<ChannelFilter>('all')
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [entity, setEntity] = useState<(typeof ENTITY_OPTIONS)[number]>('all')
  const [auditLimit, setAuditLimit] = useState(PAGE)

  const { data: departments } = useDepartments()
  const {
    data: notifications,
    isLoading: loadingNotifications,
    error: notificationsError,
  } = useNotificationLog({ type, channel, search, limit })
  const { data: audit, isLoading: loadingAudit, error: auditError } = useAuditLog({ entity, limit: auditLimit })

  const deptName = (id: string | null | undefined) =>
    departments?.find((d) => d.id === id)?.name ?? 'No department'

  const emailSent = notifications?.filter((n) => n.dispatch.email === 'sent').length ?? 0
  const emailFailed = notifications?.filter((n) => n.dispatch.email === 'failed').length ?? 0
  const emailSkipped = notifications?.filter((n) => n.dispatch.email === 'skipped').length ?? 0
  const whatsappSent = notifications?.filter((n) => n.dispatch.whatsapp === 'sent').length ?? 0
  const kpis = [
    { label: 'Email sent', value: emailSent, tone: 'text-emerald-700' },
    { label: 'Email skipped', value: emailSkipped, tone: 'text-stone-600' },
    { label: 'Email failed', value: emailFailed, tone: 'text-red-600' },
    { label: 'WhatsApp sent', value: whatsappSent, tone: 'text-emerald-700' },
  ]

  function onSearch(e: FormEvent) {
    e.preventDefault()
    setSearch(searchInput.trim())
    setLimit(PAGE)
  }

  return (
    <div className="max-w-5xl">
      <h1 className="mb-1 text-xl font-semibold tracking-tight">Logs</h1>
      <p className="mb-6 text-sm text-stone-500">
        Every message the system sent and every admin change, across all people and channels.
      </p>

      <div className="mb-4 flex gap-1 rounded-lg bg-stone-100 p-1 text-sm font-medium sm:w-fit">
        {(['notifications', 'audit'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`rounded-md px-3 py-1.5 transition ${
              tab === t ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            {t === 'notifications' ? 'Notification dispatch' : 'Audit trail'}
          </button>
        ))}
      </div>

      {tab === 'notifications' ? (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {kpis.map((k) => (
              <div key={k.label} className="rounded-lg border border-stone-200 bg-white px-3 py-2">
                <p className="text-[11px] uppercase tracking-wide text-stone-500">{k.label}</p>
                <p className={`text-xl font-semibold tabular-nums ${k.tone}`}>{k.value}</p>
              </div>
            ))}
          </div>
          <p className="mb-2 text-xs text-stone-500">Channel counts are for the loaded rows (latest {limit}).</p>

          <div className="mb-4 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => { setType('all'); setLimit(PAGE) }} className={chip(type === 'all')}>
              All types
            </button>
            {TYPE_ORDER.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => { setType(t); setLimit(PAGE) }}
                className={chip(type === t)}
              >
                {TYPE_LABELS[t]}
              </button>
            ))}
            <select
              value={channel}
              onChange={(e) => { setChannel(e.target.value as ChannelFilter); setLimit(PAGE) }}
              className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs text-stone-700"
            >
              {CHANNEL_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
            <form onSubmit={onSearch} className="flex items-center gap-1">
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Recipient email…"
                className="w-44 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs text-stone-800 placeholder:text-stone-500"
              />
              <button type="submit" className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-xs text-stone-700 hover:bg-stone-50">
                Search
              </button>
            </form>
          </div>

          {loadingNotifications && <PpcFeedback state="loading" compact />}
          {notificationsError && <PpcFeedback state="error" compact message={notificationsError.message} />}
          {notifications && notifications.length === 0 && <PpcFeedback state="empty" compact />}
          {notifications && notifications.length > 0 && (
            <div className="overflow-hidden rounded-lg border border-stone-200 bg-white shadow-sm">
              <ul className="divide-y divide-stone-100">
                {notifications.map((n) => (
                  <li key={n.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                    <img
                      src={ppcAssetUrl(notificationVisual(n.type))}
                      alt=""
                      width={32}
                      height={24}
                      className="mt-0.5 h-6 w-8 shrink-0 object-contain"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-stone-900">{n.title}</span>
                        <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-600">
                          {TYPE_LABELS[n.type]}
                        </span>
                      </div>
                      {n.body && <p className="mt-0.5 text-sm text-stone-600">{n.body}</p>}
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-stone-500">
                        <span className="font-medium text-stone-700">{n.profiles?.full_name ?? n.profiles?.email ?? 'Unknown user'}</span>
                        {n.profiles && (
                          <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${ROLE_BADGES[n.profiles.role]}`}>
                            {ROLE_LABELS[n.profiles.role]}
                          </span>
                        )}
                        <span>{deptName(n.profiles?.department_id)}</span>
                        <span className="tabular-nums">
                          {new Date(n.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                        </span>
                        {n.task_id && (
                          <Link to={`/tasks/${n.task_id}`} className="text-brand-700 hover:underline">
                            View task →
                          </Link>
                        )}
                      </p>
                    </div>
                    <ChannelBadges dispatch={n.dispatch} />
                  </li>
                ))}
              </ul>
              {notifications.length >= limit && (
                <div className="border-t border-stone-100 p-3 text-center">
                  <button
                    type="button"
                    onClick={() => setLimit((l) => l + PAGE)}
                    className="rounded-lg border border-stone-300 bg-white px-4 py-1.5 text-sm font-medium text-stone-700 transition hover:bg-stone-50 active:scale-[0.98]"
                  >
                    Load more
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {ENTITY_OPTIONS.map((e) => (
              <button
                key={e}
                type="button"
                onClick={() => { setEntity(e); setAuditLimit(PAGE) }}
                className={chip(entity === e)}
              >
                {e === 'all' ? 'All entities' : e}
              </button>
            ))}
          </div>

          {loadingAudit && <PpcFeedback state="loading" compact />}
          {auditError && <PpcFeedback state="error" compact message={auditError.message} />}
          {audit && audit.length === 0 && <PpcFeedback state="empty" compact />}
          {audit && audit.length > 0 && (
            <div className="overflow-hidden rounded-lg border border-stone-200 bg-white shadow-sm">
              <ul className="divide-y divide-stone-100">
                {audit.map((row) => (
                  <li key={row.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${ACTION_STYLES[row.action] ?? 'bg-stone-100 text-stone-600'}`}>
                        {ACTION_LABELS[row.action] ?? row.action}
                      </span>
                      <span className="text-sm text-stone-900">{auditLine(row)}</span>
                      <span className="ml-auto text-xs tabular-nums text-stone-500">
                        {new Date(row.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-stone-500">
                      by {row.actor_email ?? 'system / service role'}
                    </p>
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs text-stone-500 hover:text-stone-700">
                        Details
                      </summary>
                      <pre className="mt-1 max-h-56 overflow-auto rounded-lg bg-stone-50 p-2 text-[11px] text-stone-700">
                        {JSON.stringify(row.details, null, 2)}
                      </pre>
                    </details>
                  </li>
                ))}
              </ul>
              {audit.length >= auditLimit && (
                <div className="border-t border-stone-100 p-3 text-center">
                  <button
                    type="button"
                    onClick={() => setAuditLimit((l) => l + PAGE)}
                    className="rounded-lg border border-stone-300 bg-white px-4 py-1.5 text-sm font-medium text-stone-700 transition hover:bg-stone-50 active:scale-[0.98]"
                  >
                    Load more
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
