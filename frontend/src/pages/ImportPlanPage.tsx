import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { LiveBanner } from '../components/LiveBanner'
import { StaleChip } from '../components/StaleChip'
import { useLiveUpdate } from '../hooks/useLiveUpdate'
import { useDepartments } from '../hooks/useDepartments'
import { useMyPermissions } from '../hooks/usePermissions'
import { useProfiles } from '../hooks/useProfiles'
import { identityKey, readProduction, type Article } from '../production/import'
import { localDay } from '../production/model'
import { supabase } from '../lib/supabase'
import { Icon } from '../components/icons'
import { MonthWeekBoard } from '../components/MonthWeekBoard'
import type { MonthWeekBasis } from '../production/monthWeek'
import { listAssignments } from '../production/tasks'
import { cancelSaveJob, startSaveJob, useSaveJob } from '../production/saveJob'
import { PageHeader } from '../components/ui'
import {
  setDriveLink,
  setOneDriveLink,
  syncTrackerHistory,
  uploadSource,
  type SourceRole,
  type SourceStatus,
} from '../production/engineClient'

type Slot = {
  role: SourceRole
  label: string
  accept: string
  mode: 'upload' | 'drive' | 'onedrive'
  file: File | null
  link: string
  busy: boolean
  error: string | null
}

type Calc = {
  title: string
  buyer: string
  po: string
  quantity: number
  department_id: string
  planned_start: string | null
  planned_end: string | null
  priority: number
  identity: string
  article: Article
}

const SLOTS: Slot[] = [
  { role: 'meeting', label: 'Meeting File', accept: '.xlsx', mode: 'upload', file: null, link: '', busy: false, error: null },
  { role: 'bom', label: 'BOM', accept: '.xlsx,.xlsb,.csv', mode: 'upload', file: null, link: '', busy: false, error: null },
  { role: 'master', label: 'Trims Master', accept: '.xlsx,.xlsb,.csv', mode: 'upload', file: null, link: '', busy: false, error: null },
  { role: 'plan', label: 'Factory Plan', accept: '.xlsx,.xlsb,.csv', mode: 'upload', file: null, link: '', busy: false, error: null },
  { role: 'history', label: 'PO Alert History (Excel)', accept: '.xlsx', mode: 'drive', file: null, link: '', busy: false, error: null },
]

const EMPTY_STATUS: Record<SourceRole, SourceStatus> = {
  meeting: { role: 'meeting', source_kind: null, location: null, original_name: null, last_synced: null, last_error: null, has_document: false },
  bom: { role: 'bom', source_kind: null, location: null, original_name: null, last_synced: null, last_error: null, has_document: false },
  master: { role: 'master', source_kind: null, location: null, original_name: null, last_synced: null, last_error: null, has_document: false },
  plan: { role: 'plan', source_kind: null, location: null, original_name: null, last_synced: null, last_error: null, has_document: false },
  history: { role: 'history', source_kind: null, location: null, original_name: null, last_synced: null, last_error: null, has_document: false },
}

export function ImportPlanPage() {
  const { has } = useMyPermissions()
  const { data: departments } = useDepartments()
  const { data: profiles } = useProfiles()
  const [slots, setSlots] = useState<Slot[]>(SLOTS.map((s) => ({ ...s })))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [articles, setArticles] = useState<Article[]>([])
  const [taskCount, setTaskCount] = useState<number | null>(null)
  const [calculated, setCalculated] = useState<Calc[]>([])
  const job = useSaveJob()
  const saving = job.state === 'running'
  const lastSyncedProcessed = useRef<number | null>(null)
  const [basis, setBasis] = useState<MonthWeekBasis>('pp')

  const canManage = has('tasks.create')

  function patch(index: number, next: Partial<Slot>) {
    setSlots((prev) => prev.map((s, i) => (i === index ? { ...s, ...next } : s)))
  }

  const live = useLiveUpdate()
  const statuses = (live.statuses ?? EMPTY_STATUS) as Record<SourceRole, SourceStatus>
  const engineArticles = live.data

  useEffect(() => {
    let alive = true
    listAssignments().then((rows) => { if (alive) setTaskCount(rows.filter((r) => r.status === 'draft').length) }).catch(() => { if (alive) setTaskCount(null) })
    return () => { alive = false }
  }, [live.data?.as_of])

  async function onUpload(index: number, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    patch(index, { file, busy: true, error: null })
    try {
      await uploadSource(slots[index].role, file)
      await live.refresh()
      patch(index, { busy: false, error: null })
    } catch (err) {
      patch(index, { busy: false, error: err instanceof Error ? err.message : 'Upload failed' })
    }
  }

  async function onLink(index: number) {
    const slot = slots[index]
    patch(index, { busy: true, error: null })
    try {
      if (slot.mode === 'drive') await setDriveLink(slot.role, slot.link)
      else await setOneDriveLink(slot.role, slot.link)
      await live.refresh()
      patch(index, { busy: false, error: null })
    } catch (err) {
      patch(index, { busy: false, error: err instanceof Error ? err.message : 'Link failed' })
    }
  }

  async function onRefreshAll() {
    setBusy(true)
    setError('')
    try {
      await live.manualRefresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refresh failed')
    } finally {
      setBusy(false)
    }
  }


  async function processFiles() {
    setError('')
    setBusy(true)
    setArticles([])
    setCalculated([])
    try {
      const meetingSlot = slots.find((slot) => slot.role === 'meeting')
      if (!meetingSlot?.file) throw new Error('Select the meeting file first.')
      const parsed = await readProduction(meetingSlot.file)
      setArticles(parsed.lines)
      const dept = departments?.[0]
      if (!dept) throw new Error('No department found. Create a department before importing.')
      const planner = profiles?.[0]?.id
      if (!planner) throw new Error('No planner profile found.')
      const rows: Calc[] = parsed.lines.map((a) => ({
        title: [a.po, a.designNo, a.design, a.article].filter(Boolean).join(' / '),
        buyer: a.buyer ?? '',
        po: a.po ?? '',
        quantity: Math.max(1, Math.round(a.ordered || 0)),
        department_id: dept.id,
        planned_start: localDay(),
        planned_end: a.ex,
        priority: 3,
        identity: identityKey(a),
        article: a,
      }))
      setCalculated(rows)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read file')
    } finally {
      setBusy(false)
    }
  }

  async function saveAll() {
    if (calculated.length === 0 || saving) return
    setError('')
    try {
      const authUser = await supabase.auth?.getUser?.()
      const me = authUser?.data?.user ? { id: authUser.data.user.id } : profiles?.[0]
      if (!me) throw new Error('No user profile found')
      void startSaveJob(calculated, me.id)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed')
    }
  }

  // Persist the PO tracker (alerts + trim-stage overrides) to the backend once a
  // four-file save finishes, so the PO tracker is assigned alongside the saved
  // department tasks and survives across refreshes.
  useEffect(() => {
    if (
      job.state === 'done' &&
      job.total > 0 &&
      job.processed === job.total &&
      lastSyncedProcessed.current !== job.processed
    ) {
      lastSyncedProcessed.current = job.processed
      void syncTrackerHistory()
    }
  }, [job.state, job.processed, job.total, syncTrackerHistory])

  const readyCount = slots.filter((s) => s.role !== 'history' && statuses[s.role]?.has_document).length

  if (!canManage) {
    return (
      <div className="mx-auto max-w-xl">
        <PageHeader icon="layers" eyebrow="Planning" title="Import Plan (4-File)" description="You do not have the �Create task� right." />
        <Link to="/" className="btn btn-ghost">
          <Icon name="chevronLeft" size={14} /> Back to dashboard
        </Link>
      </div>
    )
  }

  const tabs: Array<Slot['mode']> = ['upload', 'drive', 'onedrive']
  const tabLabel = { upload: 'Upload', drive: 'Drive', onedrive: 'OneDrive' } as const

  return (
    <div className="animate-fade-in mx-auto max-w-5xl space-y-5">
      <PageHeader
        icon="layers"
        eyebrow="Planning"
        title="Import Plan (4-File)"
        description="Connect the meeting, BOM, trims master, and factory plan sources. Refresh checks all linked sources and rebuilds the article view."
        actions={
          <button className="btn btn-secondary gap-2" onClick={() => void onRefreshAll()} disabled={busy}>
            <Icon name="refresh" size={16} className={busy ? 'animate-spin' : ''} />
            Refresh all
          </button>
        }
      />

      <div className="grid gap-4 md:grid-cols-2">
        {slots.map((slot, index) => {
          const st = statuses[slot.role] ?? EMPTY_STATUS[slot.role]
          return (
            <section key={slot.role} className="card p-5">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-stone-900">{slot.label}</p>
                  <p className="mt-0.5 text-xs text-stone-500">
                    {st.source_kind ? `Source: ${st.source_kind}` : 'No source connected'}
                    {st.last_synced ? ` | synced ${new Date(st.last_synced).toLocaleString()}` : ''}
                    {live.staleSources.includes(slot.role) ? ' | stale' : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StaleChip lastSynced={st.last_synced} hasDocument={st.has_document} stale={live.staleSources.includes(slot.role)} error={st.last_error} />
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${st.has_document ? 'bg-emerald-50 text-emerald-700' : 'bg-stone-100 text-stone-500'}`}>
                    <span className={`h-1.5 w-1.5 rounded-full ${st.has_document ? 'bg-emerald-500' : 'bg-stone-300'}`} />
                    {st.has_document ? 'Ready' : 'Missing'}
                  </span>
                </div>
              </div>

              <div className="mb-4 flex gap-1 rounded-xl bg-stone-100 p-1">
                {tabs.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => patch(index, { mode, error: null })}
                    className={`flex-1 rounded-lg px-3 py-2 text-xs font-medium transition ${slot.mode === mode ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'}`}
                  >
                    {tabLabel[mode]}
                  </button>
                ))}
              </div>

              {slot.mode === 'upload' ? (
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-dashed border-stone-200 px-4 py-3 transition hover:border-stone-300 hover:bg-stone-50">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-stone-700">{slot.file?.name ?? st.original_name ?? 'Choose file'}</p>
                    <p className="mt-0.5 text-xs text-stone-400">{slot.accept.replaceAll('.', '').toUpperCase()}</p>
                  </div>
                  <span className="btn btn-secondary btn-sm shrink-0">{slot.busy ? 'Uploading�' : 'Upload'}</span>
                  <input type="file" accept={slot.accept} className="hidden" onChange={(e) => void onUpload(index, e)} disabled={slot.busy} />
                </label>
              ) : (
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-stone-600">{slot.mode === 'drive' ? 'Google Drive link' : 'OneDrive link or folder'}</label>
                  <div className="flex gap-2">
                    <input
                      className="input"
                      value={slot.link}
                      onChange={(e) => patch(index, { link: e.target.value })}
                      placeholder={slot.mode === 'drive' ? 'https://drive.google.com/...' : 'https://1drv.ms/...'}
                    />
                    <button type="button" className="btn btn-secondary shrink-0" disabled={slot.busy || !slot.link.trim()} onClick={() => void onLink(index)}>
                      {slot.busy ? 'Saving�' : 'Connect'}
                    </button>
                  </div>
                </div>
              )}

              {(slot.error || st.last_error) && (
                <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700" role="alert">{slot.error ?? st.last_error}</p>
              )}
              {st.location && <p className="mt-3 truncate text-[11px] text-stone-400">Location: {st.location}</p>}
            </section>
          )
        })}
      </div>

      <LiveBanner state={live.state} staleUpstream={live.staleUpstream} retryCount={live.retryCount} paused={live.paused}
        onRefresh={() => { void live.manualRefresh() }} intervalMs={live.intervalMs} onIntervalChange={live.setIntervalMs} />

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn btn-primary gap-2" onClick={() => void processFiles()} disabled={busy || !slots.find((s) => s.role === 'meeting')?.file}>
          <Icon name={busy ? 'refresh' : 'sparkle'} size={16} className={busy ? 'animate-spin' : ''} />
          {busy ? 'Processing�' : 'Parse meeting file'}
        </button>
        <p className="text-xs text-stone-500">{readyCount}/4 sources connected{articles.length ? ` | ${articles.length} meeting rows parsed` : ''}</p>
      </div>

      {(error || live.error) && <p className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700" role="alert">{error || live.error}</p>}

      {engineArticles && (
        <section className="card p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-stone-900">Engine articles</p>
              <p className="mt-1 text-xs text-stone-500">Live view from the trims engine after refresh.</p>
            </div>
            <span className="rounded-full bg-stone-100 px-2.5 py-1 text-[11px] font-medium text-stone-600">{engineArticles.articles.length} rows</span>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl bg-stone-50 p-3"><p className="text-[11px] uppercase tracking-wide text-stone-400">BOM missing</p><p className="mt-1 text-lg font-semibold text-stone-900">{engineArticles.articles.filter((a) => a.bom_match === 'missing').length}</p></div>
            <div className="rounded-xl bg-stone-50 p-3"><p className="text-[11px] uppercase tracking-wide text-stone-400">BOM ambiguous</p><p className="mt-1 text-lg font-semibold text-stone-900">{engineArticles.articles.filter((a) => a.bom_match === 'ambiguous').length}</p></div>
            <div className="rounded-xl bg-stone-50 p-3"><p className="text-[11px] uppercase tracking-wide text-stone-400">Master missing</p><p className="mt-1 text-lg font-semibold text-stone-900">{engineArticles.articles.filter((a) => a.master_match === 'missing').length}</p></div>
            <div className="rounded-xl bg-stone-50 p-3"><p className="text-[11px] uppercase tracking-wide text-stone-400">Warnings</p><p className="mt-1 text-lg font-semibold text-stone-900">{engineArticles.articles.reduce((n, a) => n + a.warnings.length, 0)}</p></div>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm">
              <span className="text-stone-600">WH discrepancies: <span className="font-semibold text-stone-900">{engineArticles.articles.filter((a) => a.discrepancy && a.discrepancy.kind !== 'ok').length}</span></span>
              <Link to="/warehouse" className="font-medium text-stone-900 underline underline-offset-4">View reconciliation</Link>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm">
              <span className="text-stone-600">Cutting / Sewing started: <span className="font-semibold text-stone-900">{engineArticles.articles.filter((a) => (a.cutting ?? 0) > 0).length}</span> / <span className="font-semibold text-stone-900">{engineArticles.articles.filter((a) => (a.sewing ?? 0) > 0).length}</span></span>
              <Link to="/stages" className="font-medium text-stone-900 underline underline-offset-4">View stages</Link>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm">
              <span className="text-stone-600">Packed &gt; 0: <span className="font-semibold text-stone-900">{engineArticles.articles.filter((a) => (a.packed ?? 0) > 0).length}</span></span>
              <Link to="/packing" className="font-medium text-stone-900 underline underline-offset-4">View packing</Link>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm">
              <span className="text-stone-600">Ageing 31+ / ex-factory overdue: <span className="font-semibold text-stone-900">{engineArticles.articles.filter((a) => a.ageing?.bucket === '31+').length}</span> / <span className="font-semibold text-stone-900">{engineArticles.articles.filter((a) => a.ageing?.ex_overdue).length}</span></span>
              <Link to="/ageing" className="font-medium text-stone-900 underline underline-offset-4">View ageing</Link>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm">
              <span className="text-stone-600">Draft assignments: <span className="font-semibold text-stone-900">{taskCount ?? '-'}</span></span>
              <Link to="/tasks" className="font-medium text-stone-900 underline underline-offset-4">View tasks</Link>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm">
              <span className="text-stone-600">Report snapshot ready</span>
              <Link to="/reports" className="font-medium text-stone-900 underline underline-offset-4">View report</Link>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm">
              <span className="text-stone-700">PO tracker: <span className="font-semibold text-rose-700">{engineArticles.articles.filter((a) => a.tracker?.state === 'breach').length}</span> breach, <span className="font-semibold text-amber-800">{engineArticles.articles.filter((a) => a.tracker?.state === 'watch').length}</span> watch</span>
              <Link to="/po-tracker" className="font-medium text-stone-900 underline underline-offset-4">Open PO tracker</Link>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm">
              <span className="text-stone-600">Packed &gt; 0: <span className="font-semibold text-stone-900">{engineArticles.articles.filter((a) => (a.packed ?? 0) > 0).length}</span></span>
              <Link to="/packing" className="font-medium text-stone-900 underline underline-offset-4">View packing</Link>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm">
              <span className="text-stone-600">Ageing 31+ / ex-factory overdue: <span className="font-semibold text-stone-900">{engineArticles.articles.filter((a) => a.ageing?.bucket === '31+').length}</span> / <span className="font-semibold text-stone-900">{engineArticles.articles.filter((a) => a.ageing?.ex_overdue).length}</span></span>
              <Link to="/ageing" className="font-medium text-stone-900 underline underline-offset-4">View ageing</Link>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm">
              <span className="text-stone-600">Draft assignments: <span className="font-semibold text-stone-900">{taskCount ?? '-'}</span></span>
              <Link to="/tasks" className="font-medium text-stone-900 underline underline-offset-4">View tasks</Link>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm">
              <span className="text-stone-600">Report snapshot ready</span>
              <Link to="/reports" className="font-medium text-stone-900 underline underline-offset-4">View report</Link>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm sm:col-span-2">
              <span className="text-stone-600">Trims coverage: <span className="font-semibold text-stone-900">{engineArticles.articles.filter((a) => a.coverage?.status === 'missing').length}</span> missing, <span className="font-semibold text-stone-900">{engineArticles.articles.filter((a) => a.coverage?.status === 'partial').length}</span> partial</span>
              <Link to="/trims" className="font-medium text-stone-900 underline underline-offset-4">View trims</Link>
            </div>
          </div>
          <div className="mt-5 border-t border-stone-100 pt-4">
            <MonthWeekBoard articles={engineArticles.articles} basis={basis} onBasisChange={setBasis} />
          </div>
        </section>
      )}

      {calculated.length > 0 && (
        <section className="card p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-stone-900">Calculated tasks</p>
              <p className="mt-1 text-xs text-stone-500">{calculated.length} rows ready. Existing identity keys will be updated, new ones imported.</p>
            </div>
            <div className="flex items-center gap-2">
              {saving && (
                <button className="btn btn-secondary gap-2" onClick={() => cancelSaveJob()}>
                  Cancel
                </button>
              )}
              <button className="btn btn-primary gap-2" onClick={() => void saveAll()} disabled={busy || saving}>
                <Icon name={saving ? 'refresh' : 'check'} size={16} className={saving ? 'animate-spin' : ''} />
                {saving ? `Saving ${job.processed}/${job.total}...` : 'Save all'}
              </button>
            </div>
          </div>
          {saving && (
            <div className="mt-3">
              <div className="h-2 w-full overflow-hidden rounded-full bg-stone-100">
                <div
                  className="h-full rounded-full bg-brand-500 transition-all"
                  style={{ width: `${job.total ? Math.round((job.processed / job.total) * 100) : 0}%` }}
                />
              </div>
              <p className="mt-1 text-xs text-stone-500">
                Saving in the background. You can open other pages. {job.processed} of {job.total} done, {job.created} created, {job.updated} updated.
              </p>
            </div>
          )}
          <div className="mt-4 overflow-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-stone-200 text-xs uppercase tracking-wide text-stone-400">
                  <th className="pb-2 pr-4 font-medium">PO</th>
                  <th className="pb-2 pr-4 font-medium">Buyer</th>
                  <th className="pb-2 pr-4 font-medium">Qty</th>
                  <th className="pb-2 pr-4 font-medium">Start</th>
                  <th className="pb-2 pr-4 font-medium">End</th>
                  <th className="pb-2 font-medium">Identity</th>
                </tr>
              </thead>
              <tbody>
                {calculated.slice(0, 50).map((c) => (
                  <tr key={c.identity} className="border-b border-stone-100 align-top">
                    <td className="py-2 pr-4 font-medium text-stone-800">{c.po}</td>
                    <td className="py-2 pr-4 text-stone-600">{c.buyer}</td>
                    <td className="py-2 pr-4 tabular-nums text-stone-600">{c.quantity}</td>
                    <td className="py-2 pr-4 text-stone-600">{c.planned_start ?? '�'}</td>
                    <td className="py-2 pr-4 text-stone-600">{c.planned_end ?? '�'}</td>
                    <td className="max-w-[320px] truncate py-2 font-mono text-[11px] text-stone-400">{c.identity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {calculated.length > 50 && <p className="mt-3 text-xs text-stone-500">Showing first 50 of {calculated.length}.</p>}
          </div>
        </section>
      )}

      {(job.state === 'done' || job.state === 'error') && (
        <section className={`card p-5 ${job.state === 'error' || job.failed.length ? 'border-amber-200 bg-amber-50/50' : 'border-emerald-200 bg-emerald-50/40'}`}>
          <p className="text-sm font-semibold text-stone-900">Import result{job.cancelled ? ' (cancelled)' : ''}</p>
          {job.error ? (
            <p className="mt-1 text-sm text-rose-700" role="alert">{job.error}</p>
          ) : (
            <p className="mt-1 text-sm text-stone-600">{job.created} created | {job.updated} updated | {job.failed.length} failed | {job.processed} of {job.total} rows done</p>
          )}
          {job.failed.length > 0 && (
            <ul className="mt-3 space-y-1 text-xs text-rose-700">
              {job.failed.slice(0, 20).map((f, i) => <li key={i}>{f}</li>)}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}



