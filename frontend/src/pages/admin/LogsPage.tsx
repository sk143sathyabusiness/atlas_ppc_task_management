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
import { Icon } from '../../components/icons'
import { Badge, PageHeader, StatTile, Tabs } from '../../components/ui'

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
  delete: 'bg-rose-100 text-rose-700',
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
  `chip ring-1 transition ${
    active ? 'bg-stone-900 text-white ring-stone-900' : 'bg-white text-stone-600 ring-stone-200 hover:bg-stone-100'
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
  const kpis: { label: string; value: number; icon: 'mail' | 'inbox' | 'alert' | 'bell'; tone: 'emerald' | 'neutral' | 'rose' | 'violet' }[] = [
    { label: 'Email sent', value: emailSent, icon: 'mail', tone: 'emerald' },
    { label: 'Email skipped', value: emailSkipped, icon: 'inbox', tone: 'neutral' },
    { label: 'Email failed', value: emailFailed, icon: 'alert', tone: 'rose' },
    { label: 'WhatsApp sent', value: whatsappSent, icon: 'bell', tone: 'violet' },
  ]

  function onSearch(e: FormEvent) {
    e.preventDefault()
    setSearch(searchInput.trim())
    setLimit(PAGE)
  }

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        icon="inbox"
        eyebrow="History"
        title="Logs"
        description="Every message the system sent and every admin change, across all people and channels."
      />

      <div className="mb-4">
        <Tabs
          tabs={[
            { id: 'notifications', label: 'Notification dispatch' },
            { id: 'audit', label: 'Audit trail' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </div>

      {tab === 'notifications' ? (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {kpis.map((k, i) => (
              <StatTile key={k.label} label={k.label} value={k.value} icon={k.icon} tone={k.tone} delay={i + 1} />
            ))}
          </div>
          <p className="mb-3 flex items-center gap-1.5 text-xs text-stone-500">
            <Icon name="filter" size={12} /> Channel counts are for the loaded rows (latest {limit}).
          </p>

          <div className="card animate-rise mb-4 p-3">
            <Tabs
              tabs={[{ id: 'all' as const, label: 'All types' }, ...TYPE_ORDER.map((t) => ({ id: t, label: TYPE_LABELS[t] }))]}
              value={type}
              onChange={(t) => { setType(t); setLimit(PAGE) }}
              size="sm"
            />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select
                value={channel}
                onChange={(e) => { setChannel(e.target.value as ChannelFilter); setLimit(PAGE) }}
                className="field w-auto py-1.5 text-xs"
                aria-label="Filter by channel"
              >
                {CHANNEL_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              <form onSubmit={onSearch} className="ml-auto flex items-center gap-1.5">
                <div className="relative">
                  <Icon name="search" size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400" />
                  <input
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Recipient email…"
                    className="field w-52 py-1.5 pl-8 text-xs"
                  />
                </div>
                <button type="submit" className="btn btn-ghost btn-sm">
                  Search
                </button>
              </form>
            </div>
          </div>

          {loadingNotifications && <PpcFeedback state="loading" compact />}
          {notificationsError && <PpcFeedback state="error" compact message={notificationsError.message} />}
          {notifications && notifications.length === 0 && <PpcFeedback state="empty" compact />}
          {notifications && notifications.length > 0 && (
            <div className="card animate-rise delay-1 overflow-hidden">
              <ul className="divide-y divide-stone-100">
                {notifications.map((n) => (
                  <li key={n.id} className="flex flex-wrap items-start gap-3 px-4 py-3 transition hover:bg-stone-50/70">
                    <span className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-stone-50 ring-1 ring-stone-100">
                      <img
                        src={ppcAssetUrl(notificationVisual(n.type))}
                        alt=""
                        width={32}
                        height={24}
                        className="h-6 w-8 object-contain"
                      />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-stone-900">{n.title}</span>
                        <Badge tone="neutral">{TYPE_LABELS[n.type]}</Badge>
                      </div>
                      {n.body && <p className="mt-0.5 text-sm leading-relaxed text-stone-600">{n.body}</p>}
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-stone-500">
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
                          <Link to={`/tasks/${n.task_id}`} className="font-medium text-brand-700 hover:underline">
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
                <div className="border-t border-stone-100 bg-stone-50/40 p-3 text-center">
                  <button
                    type="button"
                    onClick={() => setLimit((l) => l + PAGE)}
                    className="btn btn-ghost btn-sm"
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
          <div className="mb-4 flex flex-wrap items-center gap-1.5">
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
            <div className="card animate-rise delay-1 overflow-hidden">
              <ul className="divide-y divide-stone-100">
                {audit.map((row) => (
                  <li key={row.id} className="px-4 py-3 transition hover:bg-stone-50/70">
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
                    <details className="mt-1.5">
                      <summary className="cursor-pointer select-none text-xs font-medium text-stone-500 hover:text-stone-700">
                        Details
                      </summary>
                      <pre className="scroll-thin mt-1 max-h-56 overflow-auto rounded-lg border border-stone-100 bg-stone-50 p-2.5 text-[11px] text-stone-700">
                        {JSON.stringify(row.details, null, 2)}
                      </pre>
                    </details>
                  </li>
                ))}
              </ul>
              {audit.length >= auditLimit && (
                <div className="border-t border-stone-100 bg-stone-50/40 p-3 text-center">
                  <button
                    type="button"
                    onClick={() => setAuditLimit((l) => l + PAGE)}
                    className="btn btn-ghost btn-sm"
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
