import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDepartments } from '../hooks/useDepartments'
import { useMyPermissions } from '../hooks/usePermissions'
import { useRevokeTasks, useTasks, type RevokeResult } from '../hooks/useTasks'
import { weekLabel, weekStartOf } from '../lib/planImport'
import type { TaskWithDepartment } from '../lib/types'
import { Icon } from '../components/icons'
import { Badge, EmptyState, PageHeader, StatTile } from '../components/ui'

const PRIORITIES = [1, 2, 3, 4, 5]

function isOpen(t: TaskWithDepartment): boolean {
  return t.status === 'pending' || t.status === 'in_progress'
}

function weekOf(t: TaskWithDepartment): string {
  return weekStartOf(t.planned_end ?? t.planned_start) ?? 'none'
}

export function RevokeTasksPage() {
  const { has, isLoading: permsLoading } = useMyPermissions()
  const { data: tasks, isLoading } = useTasks()
  const { data: departments } = useDepartments()
  const revoke = useRevokeTasks()

  const [query, setQuery] = useState('')
  const [deptFilter, setDeptFilter] = useState('')
  const [weekFilter, setWeekFilter] = useState('')
  const [prioFilter, setPrioFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [reason, setReason] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [result, setResult] = useState<RevokeResult | null>(null)
  const [error, setError] = useState('')

  const canRevoke = has('tasks.revoke')
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  const deptName = (id: string) => departments?.find((d) => d.id === id)?.name ?? 'Unknown department'

  const open = useMemo(() => (tasks ?? []).filter(isOpen), [tasks])

  const weeks = useMemo(() => {
    const keys = new Set<string>()
    for (const t of open) {
      const k = weekOf(t)
      if (k !== 'none') keys.add(k)
    }
    return [...keys].sort()
  }, [open])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return open.filter((t) => {
      if (deptFilter && t.department_id !== deptFilter) return false
      if (weekFilter && weekOf(t) !== weekFilter) return false
      if (prioFilter === 'overdue' && !(t.planned_end && t.planned_end < today)) return false
      if (prioFilter && prioFilter !== 'overdue' && String(t.priority) !== prioFilter) return false
      if (statusFilter && t.status !== statusFilter) return false
      if (!q) return true
      const wk = weekOf(t)
      const hay = [
        t.title,
        t.style_ref ?? '',
        deptName(t.department_id),
        `p${t.priority}`,
        wk === 'none' ? 'unscheduled' : weekLabel(wk),
      ]
        .join(' ')
        .toLowerCase()
      return q.split(/\s+/).every((token) => hay.includes(token))
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, query, deptFilter, weekFilter, prioFilter, statusFilter, departments, today])

  const groups = useMemo(() => {
    const map = new Map<string, TaskWithDepartment[]>()
    for (const t of filtered) {
      const k = weekOf(t)
      const arr = map.get(k)
      if (arr) arr.push(t)
      else map.set(k, [t])
    }
    return [...map.entries()]
      .sort(([a], [b]) => (a === 'none' ? 1 : b === 'none' ? -1 : a.localeCompare(b)))
      .map(([k, lines]) => ({ key: k === 'none' ? null : k, lines }))
  }, [filtered])

  // Selected tasks that are still open. Filtered-out selections stay selected.
  const selectedTasks = useMemo(() => open.filter((t) => selected.has(t.id)), [open, selected])
  const visibleIds = useMemo(() => filtered.map((t) => t.id), [filtered])
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id))

  const overdueCount = useMemo(
    () => open.filter((t) => t.planned_end && t.planned_end < today).length,
    [open, today],
  )

  function setSelection(ids: string[], on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev)
      for (const id of ids) {
        if (on) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }

  function toggle(id: string) {
    setSelection([id], !selected.has(id))
  }

  function clearSelection() {
    setSelected(new Set())
  }

  function submit() {
    setError('')
    if (selectedTasks.length === 0) return
    revoke.mutate(
      { taskIds: selectedTasks.map((t) => t.id), reason },
      {
        onSuccess: (data) => {
          setResult(data)
          setConfirming(false)
          clearSelection()
          setReason('')
        },
        onError: (e) => setError(e instanceof Error ? e.message : 'Could not revoke the tasks'),
      },
    )
  }

  if (permsLoading) {
    return (
      <div className="space-y-3">
        <div className="skeleton h-20 rounded-2xl" />
        <div className="skeleton h-64 rounded-2xl" />
      </div>
    )
  }

  if (!canRevoke) {
    return (
      <div className="mx-auto max-w-xl">
        <PageHeader icon="revoke" eyebrow="Tasks" title="Revoke tasks" />
        <EmptyState
          icon="lock"
          title="You do not have the right to revoke tasks"
          description="Revoking assigned tasks belongs to admin, master admin and management. Ask an admin to grant you the “Revoke assigned tasks” right."
          action={
            <Link to="/access" className="btn btn-ghost">
              <Icon name="shield" size={14} /> See your access
            </Link>
          }
        />
      </div>
    )
  }

  const summaryDepts = new Map<string, number>()
  const summaryPriorities = new Map<number, number>()
  for (const t of selectedTasks) {
    summaryDepts.set(deptName(t.department_id), (summaryDepts.get(deptName(t.department_id)) ?? 0) + 1)
    summaryPriorities.set(t.priority, (summaryPriorities.get(t.priority) ?? 0) + 1)
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        icon="revoke"
        eyebrow="Tasks"
        title="Revoke assigned tasks"
        description="Take assigned tasks back from a department, one task or many at once. Pick a whole week or a priority, review the list, then revoke. Revoked tasks become cancelled and move to the archive."
      />

      {result && (
        <div className="animate-pop mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <p className="flex items-center gap-2 font-medium">
            <Icon name="checkCircle" size={15} />
            Revoked {result.revoked} task{result.revoked === 1 ? '' : 's'}.
            {result.skipped > 0 && ` Skipped ${result.skipped}.`}
          </p>
          {result.skipped_details.length > 0 && (
            <ul className="mt-2 space-y-1 pl-6 text-xs text-emerald-700">
              {result.skipped_details.slice(0, 8).map((s) => (
                <li key={s.id}>
                  {s.title ?? s.id} — {s.reason}
                </li>
              ))}
              {result.skipped_details.length > 8 && <li>…and {result.skipped_details.length - 8} more.</li>}
            </ul>
          )}
        </div>
      )}

      {error && (
        <p className="animate-pop mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          <Icon name="alert" size={14} /> {error}
        </p>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Open tasks" value={open.length} hint="Can be revoked" icon="layers" />
        <StatTile label="Matching filters" value={filtered.length} hint="Shown below" icon="filter" tone="sky" />
        <StatTile label="Selecting" value={selectedTasks.length} hint="Ready to revoke" icon="check" tone={selectedTasks.length ? 'rose' : 'neutral'} />
        <StatTile label="Overdue" value={overdueCount} hint="Past planned end" icon="clock" tone={overdueCount ? 'rose' : 'neutral'} />
      </div>

      {/* filters */}
      <div className="card mb-4 flex flex-wrap items-center gap-2 p-3">
        <div className="relative">
          <Icon name="search" size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search task, style, department…"
            className="field w-60 py-1.5 pl-8 text-xs"
            aria-label="Search tasks"
          />
        </div>
        <select
          value={deptFilter}
          onChange={(e) => setDeptFilter(e.target.value)}
          className="field w-auto py-1.5 text-xs"
          aria-label="Filter by department"
        >
          <option value="">All departments</option>
          {departments?.map((d) => (
            <option key={d.id} value={d.id}>{d.name}</option>
          ))}
        </select>
        <select
          value={weekFilter}
          onChange={(e) => setWeekFilter(e.target.value)}
          className="field w-auto py-1.5 text-xs"
          aria-label="Filter by week"
        >
          <option value="">All weeks</option>
          {weeks.map((w) => (
            <option key={w} value={w}>{weekLabel(w)}</option>
          ))}
          <option value="none">Unscheduled</option>
        </select>
        <select
          value={prioFilter}
          onChange={(e) => setPrioFilter(e.target.value)}
          className="field w-auto py-1.5 text-xs"
          aria-label="Filter by priority"
        >
          <option value="">All priorities</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={String(p)}>Priority P{p}</option>
          ))}
          <option value="overdue">Overdue</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="field w-auto py-1.5 text-xs"
          aria-label="Filter by status"
        >
          <option value="">Any status</option>
          <option value="pending">Pending</option>
          <option value="in_progress">In progress</option>
        </select>
        <span className="ml-auto text-xs tabular-nums text-stone-500">{filtered.length} shown</span>
      </div>

      {/* selection bar */}
      <div className="card mb-4 flex flex-wrap items-center gap-2 p-3">
        <label className="flex items-center gap-2 text-xs font-medium text-stone-700">
          <input
            type="checkbox"
            checked={allVisibleSelected}
            onChange={(e) => setSelection(visibleIds, e.target.checked)}
            disabled={visibleIds.length === 0}
            className="h-4 w-4 rounded border-stone-300 accent-stone-900"
          />
          Select all shown
        </label>
        <button
          type="button"
          onClick={clearSelection}
          disabled={selectedTasks.length === 0}
          className="btn btn-ghost btn-sm"
        >
          <Icon name="x" size={13} /> Clear selection
        </button>

        <span className="mx-1 hidden h-5 w-px bg-stone-200 sm:block" />

        <span className="text-[11px] font-semibold uppercase tracking-wide text-stone-400">By priority</span>
        {PRIORITIES.map((p) => {
          const ids = filtered.filter((t) => t.priority === p).map((t) => t.id)
          const allOn = ids.length > 0 && ids.every((id) => selected.has(id))
          return (
            <button
              key={p}
              type="button"
              disabled={ids.length === 0}
              onClick={() => setSelection(ids, !allOn)}
              className={`chip ring-1 transition ${
                allOn
                  ? 'bg-stone-900 text-white ring-stone-900'
                  : ids.length > 0
                    ? 'bg-white text-stone-700 ring-stone-200 hover:bg-brand-50 hover:text-brand-800 hover:ring-brand-300'
                    : 'cursor-not-allowed bg-stone-50 text-stone-300 ring-stone-200'
              }`}
            >
              P{p} <span className="tabular-nums opacity-70">{ids.length}</span>
            </button>
          )
        })}
        {overdueCount > 0 && (
          <button
            type="button"
            onClick={() => setSelection(filtered.filter((t) => t.planned_end && t.planned_end < today).map((t) => t.id), true)}
            className="chip bg-white text-rose-700 ring-1 ring-rose-200 transition hover:bg-rose-50"
          >
            <Icon name="clock" size={11} /> All overdue
          </button>
        )}

        <button
          type="button"
          disabled={selectedTasks.length === 0}
          onClick={() => {
            setError('')
            setConfirming(true)
          }}
          className="btn btn-primary ml-auto"
        >
          <Icon name="revoke" size={14} /> Review and revoke ({selectedTasks.length})
        </button>
      </div>

      {selectedTasks.length > 0 && selectedTasks.length !== filtered.filter((t) => selected.has(t.id)).length && (
        <p className="mb-3 px-1 text-[11px] text-stone-500">
          {selectedTasks.length - filtered.filter((t) => selected.has(t.id)).length} selected task
          {selectedTasks.length - filtered.filter((t) => selected.has(t.id)).length === 1 ? ' is' : 's are'} hidden by the current filters.
        </p>
      )}

      {isLoading ? (
        <div className="skeleton h-64 rounded-2xl" />
      ) : open.length === 0 ? (
        <EmptyState
          icon="inbox"
          title="No open tasks to revoke"
          description="Only pending and in-progress tasks can be revoked. Completed and cancelled tasks are already in the archive."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="search"
          title="No tasks match these filters"
          description="Try another week, priority or department."
          action={
            <button
              type="button"
              onClick={() => {
                setQuery('')
                setDeptFilter('')
                setWeekFilter('')
                setPrioFilter('')
                setStatusFilter('')
              }}
              className="btn btn-ghost btn-sm"
            >
              Reset filters
            </button>
          }
        />
      ) : (
        <div className="space-y-4">
          {groups.map((g) => {
            const ids = g.lines.map((l) => l.id)
            const allOn = ids.every((id) => selected.has(id))
            const someOn = ids.some((id) => selected.has(id))
            return (
              <section key={g.key ?? 'none'} className="card overflow-hidden">
                <div className="flex flex-wrap items-center gap-2 border-b border-stone-100 bg-stone-50/60 px-4 py-2.5">
                  <label className="flex items-center gap-2 text-sm font-semibold text-stone-900">
                    <input
                      type="checkbox"
                      checked={allOn}
                      ref={(el) => {
                        if (el) el.indeterminate = someOn && !allOn
                      }}
                      onChange={(e) => setSelection(ids, e.target.checked)}
                      className="h-4 w-4 rounded border-stone-300 accent-stone-900"
                      aria-label={`Select ${g.key ? weekLabel(g.key) : 'unscheduled tasks'}`}
                    />
                    {g.key ? weekLabel(g.key) : 'Unscheduled'}
                  </label>
                  <span className="text-[11px] tabular-nums text-stone-500">
                    {g.lines.length} task{g.lines.length === 1 ? '' : 's'} · {ids.filter((id) => selected.has(id)).length} selected
                  </span>
                </div>
                <div className="scroll-thin overflow-x-auto">
                  <table className="w-full min-w-[44rem] text-left text-sm">
                    <thead>
                      <tr className="border-b border-stone-100">
                        {['', 'Pri', 'Task', 'Department', 'Status', 'Planned end'].map((h, i) => (
                          <th key={i} className="px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-stone-400">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {g.lines.map((t) => {
                        const late = !!t.planned_end && t.planned_end < today
                        const on = selected.has(t.id)
                        return (
                          <tr key={t.id} className={on ? 'bg-brand-50/50' : 'transition hover:bg-stone-50/70'}>
                            <td className="w-10 px-4 py-2.5">
                              <input
                                type="checkbox"
                                checked={on}
                                onChange={() => toggle(t.id)}
                                className="h-4 w-4 rounded border-stone-300 accent-stone-900"
                                aria-label={`Select ${t.title}`}
                              />
                            </td>
                            <td className="px-4 py-2.5">
                              <span
                                className={`inline-grid h-6 w-6 place-items-center rounded-md text-xs font-bold tabular-nums ${
                                  t.priority <= 2
                                    ? 'bg-rose-100 text-rose-700'
                                    : t.priority === 3
                                      ? 'bg-brand-100 text-brand-800'
                                      : 'bg-stone-100 text-stone-500'
                                }`}
                              >
                                {t.priority}
                              </span>
                            </td>
                            <td className="px-4 py-2.5">
                              <Link to={`/tasks/${t.id}`} className="font-medium text-stone-900 hover:underline">
                                {t.title}
                              </Link>
                              {t.style_ref && <div className="font-mono text-[11px] text-stone-400">{t.style_ref}</div>}
                            </td>
                            <td className="px-4 py-2.5 text-stone-700">{deptName(t.department_id)}</td>
                            <td className="px-4 py-2.5">
                              <Badge tone={t.status === 'in_progress' ? 'sky' : 'neutral'} dot>
                                {t.status === 'in_progress' ? 'In progress' : 'Pending'}
                              </Badge>
                            </td>
                            <td className="px-4 py-2.5">
                              <span className={`tabular-nums ${late ? 'font-medium text-rose-600' : 'text-stone-600'}`}>
                                {t.planned_end ?? '—'}
                              </span>
                              {late && <div className="text-[10px] font-medium uppercase tracking-wide text-rose-500">overdue</div>}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )
          })}
        </div>
      )}

      {/* confirm + preview */}
      {confirming && (
        <div
          className="fixed inset-0 z-[70] flex items-start justify-center bg-stone-950/40 px-4 py-10 backdrop-blur-sm"
          onMouseDown={() => !revoke.isPending && setConfirming(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Review and revoke tasks"
            onMouseDown={(e) => e.stopPropagation()}
            className="animate-pop flex max-h-[80vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl"
          >
            <div className="flex items-center gap-2 border-b border-stone-100 px-4 py-3">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-rose-100 text-rose-700">
                <Icon name="revoke" size={16} />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-stone-900">Revoke {selectedTasks.length} assigned task{selectedTasks.length === 1 ? '' : 's'}?</h2>
                <p className="text-xs text-stone-500">Check the list before you confirm.</p>
              </div>
              <button
                type="button"
                onClick={() => !revoke.isPending && setConfirming(false)}
                aria-label="Close"
                className="ml-auto rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <Icon name="x" size={16} />
              </button>
            </div>

            <div className="scroll-thin flex-1 space-y-3 overflow-y-auto px-4 py-3">
              <div className="flex flex-wrap gap-1.5">
                {[...summaryPriorities.entries()]
                  .sort(([a], [b]) => a - b)
                  .map(([p, n]) => (
                    <span key={p} className="chip bg-stone-100 text-stone-700">P{p} · {n}</span>
                  ))}
                {[...summaryDepts.entries()].map(([name, n]) => (
                  <span key={name} className="chip bg-sky-50 text-sky-800 ring-1 ring-sky-200">{name} · {n}</span>
                ))}
              </div>

              <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200">
                {selectedTasks.map((t) => (
                  <li key={t.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                    <span className="grid h-5 w-5 shrink-0 place-items-center rounded bg-stone-100 text-[10px] font-bold text-stone-600">{t.priority}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-stone-900">{t.title}</span>
                      <span className="block truncate text-[11px] text-stone-500">
                        {deptName(t.department_id)} · {t.planned_end ?? 'no planned end'}
                      </span>
                    </span>
                    <span className="shrink-0 text-[11px] capitalize text-stone-500">{t.status.replace('_', ' ')}</span>
                  </li>
                ))}
              </ul>

              <div>
                <label htmlFor="revoke-reason" className="label">Reason (optional)</label>
                <input
                  id="revoke-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. plan changed, order cancelled"
                  className="field mt-1"
                  maxLength={200}
                />
              </div>

              <p className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
                <Icon name="alert" size={13} className="mt-0.5 shrink-0" />
                Revoked tasks become cancelled and move to the Archive. The department gets a notification. Completed or already cancelled tasks are skipped and reported back.
              </p>

              {error && (
                <p className="flex items-center gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  <Icon name="alert" size={14} className="shrink-0" /> {error}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 border-t border-stone-100 bg-stone-50/60 px-4 py-3">
              <button
                type="button"
                onClick={submit}
                disabled={revoke.isPending || selectedTasks.length === 0}
                className="btn btn-primary bg-rose-600 hover:bg-rose-700"
              >
                <Icon name="revoke" size={14} />
                {revoke.isPending ? 'Revoking…' : `Revoke ${selectedTasks.length} task${selectedTasks.length === 1 ? '' : 's'}`}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(false)}
                disabled={revoke.isPending}
                className="btn btn-ghost"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
