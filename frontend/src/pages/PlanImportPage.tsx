import { Fragment, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDepartments } from '../hooks/useDepartments'
import { useCalendar } from '../hooks/useCalendar'
import { useMyPermissions } from '../hooks/usePermissions'
import { useCreateTasksBulk, useTasks } from '../hooks/useTasks'
import { readPlanFile, isPlanFile, PLAN_FILE_EXTENSIONS } from '../lib/planFile'
import {
  alreadyOpenKeys,
  clampPlan,
  groupLinesByWeek,
  guessDepartment,
  parseWorkbook,
  taskTitleFor,
  weekLabel,
  weekStartOf,
  type ParsedPlan,
  type PlanLine,
  type PlanSheet,
} from '../lib/planImport'
import { Icon } from '../components/icons'
import { Badge, EmptyState, PageHeader, StatTile } from '../components/ui'

interface SheetChoice {
  departmentId: string
  excluded: Set<string>
  /** Priorities changed by hand, keyed by line key. */
  priorities: Record<string, number>
}

/** Class for the priority select: colour follows the level, p = -1 marks a manual override. */
function priorityField(p: number): string {
  if (p === -1) return 'border-brand-400 bg-brand-50 text-brand-800'
  if (p === 1) return 'border-rose-300 bg-rose-50 text-rose-700'
  if (p === 2) return 'border-amber-300 bg-amber-50 text-amber-800'
  if (p === 3) return 'border-brand-300 bg-brand-50 text-brand-800'
  return 'text-stone-700'
}

function fmtDate(d: string | null): string {
  if (!d) return '—'
  return new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
}

/** Search text of a line: title, block, buyer, order, sheet and its week. */
function matchesQuery(l: PlanLine, q: string, sheet: string): boolean {
  if (!q) return true
  const date = l.plannedEnd ?? l.plannedStart
  const weekStart = weekStartOf(date)
  const hay = [
    l.title,
    l.block,
    l.buyer,
    l.order,
    l.product,
    l.design,
    l.styleRef ?? '',
    sheet,
    weekStart ? weekLabel(weekStart) : 'unscheduled',
  ]
    .join(' ')
    .toLowerCase()
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((t) => hay.includes(t))
}

export function PlanImportPage() {
  const { has } = useMyPermissions()
  const { data: departments } = useDepartments()
  const { data: calendar } = useCalendar()
  const createBulk = useCreateTasksBulk()
  const { data: existingTasks } = useTasks()

  const [plan, setPlan] = useState<ParsedPlan | null>(null)
  const [fileName, setFileName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [choices, setChoices] = useState<Record<string, SheetChoice>>({})
  const [result, setResult] = useState<{ created: number; failed: string[] } | null>(null)
  const [query, setQuery] = useState('')
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const assignable = useMemo(() => (departments ?? []).filter((d) => d.is_assignable), [departments])

  function defaultsFor(parsed: ParsedPlan, depts: typeof assignable): Record<string, SheetChoice> {
    const next: Record<string, SheetChoice> = {}
    for (const s of parsed.sheets) {
      const departmentId = guessDepartment(s.name, depts) ?? ''
      // Anything already open for that department starts unticked so a
      // re-uploaded plan does not create the same task twice.
      next[s.name] = {
        departmentId,
        excluded: alreadyOpenKeys(s.lines, departmentId, existingTasks ?? []),
        priorities: {},
      }
    }
    return next
  }

  async function handleFile(file: File) {
    setError('')
    setResult(null)
    setPlan(null)
    setQuery('')
    if (!isPlanFile(file)) {
      setError(`Unsupported file. Use one of: ${PLAN_FILE_EXTENSIONS.join(', ')}.`)
      return
    }
    setBusy(true)
    setFileName(file.name)
    try {
      const sheets = await readPlanFile(file)
      const parsed = parseWorkbook(sheets, { today: new Date() })
      setPlan(parsed)
      setChoices(defaultsFor(parsed, assignable))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read the workbook.')
    } finally {
      setBusy(false)
    }
  }

  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (file) void handleFile(file)
    e.target.value = ''
  }

  /** Tick or untick a set of lines in one sheet. */
  function setIncluded(sheet: string, keys: string[], include: boolean) {
    setChoices((prev) => {
      const cur = prev[sheet]
      if (!cur) return prev
      const excluded = new Set(cur.excluded)
      for (const key of keys) {
        if (include) excluded.delete(key)
        else excluded.add(key)
      }
      return { ...prev, [sheet]: { ...cur, excluded } }
    })
  }

  /** Set (or reset, with null) the priority of a set of lines in one sheet. */
  function setPriorities(sheet: string, keys: string[], priority: number | null) {
    setChoices((prev) => {
      const cur = prev[sheet]
      if (!cur) return prev
      const priorities = { ...cur.priorities }
      for (const key of keys) {
        if (priority === null) delete priorities[key]
        else priorities[key] = priority
      }
      return { ...prev, [sheet]: { ...cur, priorities } }
    })
  }

  const q = query.trim()

  /** Lines of a sheet that match the current search. */
  function visibleLines(sheet: PlanSheet): PlanLine[] {
    return sheet.lines.filter((l) => matchesQuery(l, q, sheet.name))
  }

  /** Tick or untick every shown line across all sheets. */
  function setAllIncluded(include: boolean) {
    setChoices((prev) => {
      const next: Record<string, SheetChoice> = { ...prev }
      for (const s of sheetsWithLines) {
        const cur = prev[s.name]
        if (!cur) continue
        const excluded = new Set(cur.excluded)
        for (const l of visibleLines(s)) {
          if (include) excluded.delete(l.key)
          else excluded.add(l.key)
        }
        next[s.name] = { ...cur, excluded }
      }
      return next
    })
  }

  /** Set (or reset, with null) the priority of every shown line across all sheets. */
  function setAllPriorities(priority: number | null) {
    setChoices((prev) => {
      const next: Record<string, SheetChoice> = { ...prev }
      for (const s of sheetsWithLines) {
        const cur = prev[s.name]
        if (!cur) continue
        const priorities = { ...cur.priorities }
        for (const l of visibleLines(s)) {
          if (priority === null) delete priorities[l.key]
          else priorities[l.key] = priority
        }
        next[s.name] = { ...cur, priorities }
      }
      return next
    })
  }

  function toggleLine(sheet: string, key: string) {
    setChoices((prev) => {
      const cur = prev[sheet]
      if (!cur) return prev
      const excluded = new Set(cur.excluded)
      if (excluded.has(key)) excluded.delete(key)
      else excluded.add(key)
      return { ...prev, [sheet]: { ...cur, excluded } }
    })
  }

  function setDepartment(sheet: string, departmentId: string) {
    setChoices((prev) => {
      const cur = prev[sheet]
      const lines = plan?.sheets.find((s) => s.name === sheet)?.lines ?? []
      // Re-run the "already open" check against the newly chosen department,
      // keeping any lines the person unticked by hand.
      const excluded = new Set<string>(alreadyOpenKeys(lines, departmentId, existingTasks ?? []))
      if (cur) for (const key of cur.excluded) excluded.add(key)
      return { ...prev, [sheet]: { departmentId, excluded, priorities: cur?.priorities ?? {} } }
    })
  }

  function setPriority(sheet: string, key: string, priority: number) {
    setChoices((prev) => {
      const cur = prev[sheet]
      if (!cur) return prev
      return { ...prev, [sheet]: { ...cur, priorities: { ...cur.priorities, [key]: priority } } }
    })
  }

  function resetPriority(sheet: string, key: string) {
    setChoices((prev) => {
      const cur = prev[sheet]
      if (!cur) return prev
      const priorities = { ...cur.priorities }
      delete priorities[key]
      return { ...prev, [sheet]: { ...cur, priorities } }
    })
  }

  const sheetsWithLines: PlanSheet[] = (plan?.sheets ?? []).filter((s) => s.lines.length > 0)
  const unsupported = (plan?.sheets ?? []).filter((s) => s.unsupported)

  const selectedLines: { line: PlanLine; departmentId: string; priority: number }[] = useMemo(() => {
    const out: { line: PlanLine; departmentId: string; priority: number }[] = []
    for (const s of sheetsWithLines) {
      const choice = choices[s.name]
      if (!choice?.departmentId) continue
      for (const l of s.lines) {
        if (!choice.excluded.has(l.key)) {
          out.push({ line: l, departmentId: choice.departmentId, priority: choice.priorities[l.key] ?? l.priority })
        }
      }
    }
    return out
  }, [sheetsWithLines, choices])

  const totalUnits = selectedLines.reduce((sum, { line }) => sum + line.quantity, 0)
  const readySheets = sheetsWithLines.filter((s) => choices[s.name]?.departmentId).length

  async function onCreate() {
    if (selectedLines.length === 0) return
    setBusy(true)
    setError('')
    setResult(null)
    const payload = selectedLines.map(({ line, departmentId, priority }) => {
      const window = clampPlan(line, new Date(), calendar ?? [])
      return {
        title: taskTitleFor(line),
        style_ref: line.styleRef,
        quantity: Math.max(1, Math.round(line.quantity)),
        department_id: departmentId,
        priority,
        planned_start: window.planned_start,
        planned_end: window.planned_end,
      }
    })
    try {
      const { created, error: insertError } = await createBulk.mutateAsync(payload)
      setResult({ created, failed: insertError ? [insertError] : [] })
      if (created > 0) {
        // Drop the lines that actually made it, so a retry does not duplicate them.
        const doneKeys = new Set(selectedLines.slice(0, created).map((x) => x.line.key))
        setPlan((prev) =>
          prev
            ? {
                ...prev,
                sheets: prev.sheets.map((s) => ({ ...s, lines: s.lines.filter((l) => !doneKeys.has(l.key)) })),
              }
            : prev,
        )
        setChoices((prev) => {
          const next: Record<string, SheetChoice> = {}
          for (const [name, c] of Object.entries(prev)) {
            const priorities: Record<string, number> = {}
            for (const [k, v] of Object.entries(c.priorities)) if (!doneKeys.has(k)) priorities[k] = v
            next[name] = { ...c, priorities }
          }
          return next
        })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the tasks.')
    } finally {
      setBusy(false)
    }
  }

  if (!has('tasks.create')) {
    return (
      <div className="mx-auto max-w-xl">
        <PageHeader icon="layers" eyebrow="Planning" title="Import factory plan" description="You do not have the “Create task” right." />
        <Link to="/" className="btn btn-ghost">
          <Icon name="chevronLeft" size={14} /> Back to dashboard
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon="layers"
        eyebrow="Planning"
        title="Import factory plan"
        description="Turn a factory plan workbook into tasks in one go. Sheets become task groups, repeated daily plan rows collapse into one task per order line, and each sheet is assigned to a department before anything is created."
        actions={
          <Link to="/" className="btn btn-ghost btn-sm">
            <Icon name="chevronLeft" size={13} /> Dashboard
          </Link>
        }
      />

      {/* 1. File */}
      <section className="card animate-rise overflow-hidden">
        <div className="flex items-center gap-2 border-b border-stone-100 px-4 py-2.5">
          <span className="grid h-5 w-5 place-items-center rounded-full bg-stone-900 text-[10px] font-bold text-white">1</span>
          <h2 className="text-sm font-semibold text-stone-900">Choose the plan file</h2>
          <span className="ml-auto text-[11px] text-stone-400">{PLAN_FILE_EXTENSIONS.join(' · ')}</span>
        </div>
        <div className="p-4">
          <input
            ref={inputRef}
            type="file"
            accept={PLAN_FILE_EXTENSIONS.join(',')}
            onChange={onPick}
            className="sr-only"
            aria-label="Plan workbook file"
          />
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              const file = e.dataTransfer.files?.[0]
              if (file) void handleFile(file)
            }}
            className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition ${
              dragging ? 'border-brand-500 bg-brand-50/70' : 'border-stone-200 bg-stone-50/50'
            }`}
          >
            {busy ? (
              <p className="flex items-center gap-2 text-sm font-medium text-stone-700">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-500 border-t-transparent" />
                Reading {fileName || 'workbook'}…
              </p>
            ) : (
              <>
                <span className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-white text-brand-600 shadow-sm ring-1 ring-stone-200">
                  <Icon name="layers" size={22} />
                </span>
                <p className="text-sm font-medium text-stone-900">Drop your factory plan here</p>
                <p className="mt-1 max-w-md text-xs leading-relaxed text-stone-500">
                  or pick a file — the plan stays in your browser until you press <span className="font-medium text-stone-700">Create tasks</span>.
                </p>
                <button type="button" onClick={() => inputRef.current?.click()} className="btn btn-primary btn-sm mt-4">
                  <Icon name="plus" size={13} /> Browse files
                </button>
                {fileName && <p className="mt-2 text-[11px] text-stone-400">Last file: {fileName}</p>}
              </>
            )}
          </div>
          {error && (
            <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
              <Icon name="alert" size={14} className="mt-0.5 shrink-0" /> {error}
            </p>
          )}
        </div>
      </section>

      {plan && sheetsWithLines.length === 0 && (
        <EmptyState
          icon="inbox"
          title="No plan rows found"
          description={
            unsupported.length > 0
              ? `${unsupported.length} sheet${unsupported.length === 1 ? '' : 's'} had no quantity column (status logs like “wh to cutting sts” are skipped). Check the file contains a plan block with a Qty column.`
              : 'None of the sheets contained a buyer/qty/product header block we recognise.'
          }
        />
      )}

      {plan && sheetsWithLines.length > 0 && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile label="Sheets with plans" value={sheetsWithLines.length} hint={`${readySheets} ready with a department`} icon="grid" tone="brand" />
            <StatTile label="Order lines" value={selectedLines.length} hint={`${plan.lines.length - selectedLines.length} excluded or unassigned`} icon="layers" tone="sky" />
            <StatTile label="Units" value={selectedLines.length ? totalUnits.toLocaleString('en-IN') : 0} hint="Total quantity to create" icon="target" tone="emerald" />
            <StatTile label="Rows skipped" value={plan.skipped} hint="Totals and capacity rows" icon="filter" tone="neutral" />
          </div>

          {unsupported.length > 0 && (
            <p className="flex items-start gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-xs text-stone-500">
              <Icon name="inbox" size={13} className="mt-0.5 shrink-0" />
              Skipped status sheets (no Qty column): {unsupported.map((s) => s.name.trim()).join(', ')}.
            </p>
          )}

          {/* 2. Review per sheet */}
          <section>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="grid h-5 w-5 place-items-center rounded-full bg-stone-900 text-[10px] font-bold text-white">2</span>
              <h2 className="text-sm font-semibold text-stone-900">Review and choose a department for each sheet</h2>
            </div>
            <div className="card mb-3 flex flex-wrap items-center gap-2 px-3 py-2.5">
              <div className="relative min-w-[12rem] flex-1">
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search task, buyer, order, block, week…"
                  aria-label="Search plan lines"
                  className="field w-full py-1.5 pl-8 text-xs"
                />
                <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400">
                  <Icon name="search" size={13} />
                </span>
              </div>
              <button type="button" onClick={() => setAllIncluded(true)} className="btn btn-ghost btn-sm">
                Select all{query ? ' shown' : ''}
              </button>
              <button type="button" onClick={() => setAllIncluded(false)} className="btn btn-ghost btn-sm">
                Deselect all{query ? ' shown' : ''}
              </button>
              <label htmlFor="bulk-priority" className="ml-1 text-[11px] font-medium text-stone-500">
                Priority for all{query ? ' shown' : ''}
              </label>
              <select
                id="bulk-priority"
                value=""
                onChange={(e) => {
                  const v = e.target.value
                  setAllPriorities(v === 'default' ? null : Number(v))
                  e.target.value = ''
                }}
                className="field w-auto py-1.5 text-xs"
              >
                <option value="">Set…</option>
                {[1, 2, 3, 4, 5].map((p) => (
                  <option key={p} value={p}>
                    P{p}
                  </option>
                ))}
                <option value="default">Reset to default</option>
              </select>
            </div>
            <div className="space-y-3">
              {sheetsWithLines.map((sheet, idx) => {
                const choice = choices[sheet.name] ?? { departmentId: '', excluded: new Set<string>() }
                const active = sheet.lines.filter((l) => !choice.excluded.has(l.key))
                const sheetUnits = active.reduce((s, l) => s + l.quantity, 0)
                const dept = departments?.find((d) => d.id === choice.departmentId)
                const alreadyOpen = choice.departmentId
                  ? alreadyOpenKeys(sheet.lines, choice.departmentId, existingTasks ?? []).size
                  : 0
                const shown = visibleLines(sheet)
                const weeks = groupLinesByWeek(shown)
                return (
                  <article key={sheet.name} className={`card animate-rise overflow-hidden ${idx < 4 ? `delay-${idx + 1}` : ''}`}>
                    <div className="flex flex-wrap items-center gap-3 border-b border-stone-100 bg-stone-50/60 px-4 py-2.5">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-stone-900 text-[10px] font-bold uppercase text-white">
                        {sheet.name.trim().slice(0, 3)}
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-stone-900">{sheet.name.trim()}</h3>
                        <p className="text-[11px] text-stone-500">
                          {active.length} of {sheet.lines.length} lines · {sheetUnits.toLocaleString('en-IN')} units
                          {query && ` · ${shown.length} shown for “${query.trim()}”`}
                          {sheet.skipped > 0 && ` · ${sheet.skipped} rows skipped`}
                          {alreadyOpen > 0 && ` · ${alreadyOpen} already open, unticked`}
                        </p>
                      </div>
                      <div className="ml-auto flex items-center gap-2">
                        <label htmlFor={`dept-${idx}`} className="text-[11px] font-medium text-stone-500">
                          Department
                        </label>
                        <select
                          id={`dept-${idx}`}
                          value={choice.departmentId}
                          onChange={(e) => setDepartment(sheet.name, e.target.value)}
                          className={`field w-auto py-1.5 text-xs ${choice.departmentId ? '' : 'border-amber-300 bg-amber-50/50'}`}
                          aria-label={`Department for sheet ${sheet.name.trim()}`}
                        >
                          <option value="">Choose…</option>
                          {assignable.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                        {!choice.departmentId && <Badge tone="amber">Needs a department</Badge>}
                        {choice.departmentId && dept && <Badge tone="emerald" dot>{dept.name}</Badge>}
                      </div>
                    </div>

                    <div className="scroll-thin max-h-72 overflow-auto">
                      <table className="w-full min-w-[40rem] text-left text-sm">
                        <thead className="sticky top-0 z-10 bg-white">
                          <tr className="border-b border-stone-100">
                            {['', 'Task', 'Block', 'Buyer · Order', 'Qty', 'Plan window', 'Priority'].map((h, i) => (
                              <th key={i} className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-stone-400">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100">
                          {weeks.length === 0 && (
                            <tr>
                              <td colSpan={7} className="px-3 py-8 text-center text-xs text-stone-500">
                                No lines match “{query.trim()}”.
                              </td>
                            </tr>
                          )}
                          {weeks.map((week) => {
                            const weekKeys = week.lines.map((l) => l.key)
                            const weekOn = week.lines.every((l) => !choice.excluded.has(l.key))
                            const weekUnits = week.lines.reduce((s, l) => s + l.quantity, 0)
                            const weekName = week.key ? `week ${weekLabel(week.key)}` : 'unscheduled lines'
                            return (
                              <Fragment key={week.key ?? 'unscheduled'}>
                                <tr className="bg-stone-50/80">
                                  <td className="px-3 py-2">
                                    <input
                                      type="checkbox"
                                      checked={weekOn}
                                      onChange={() => setIncluded(sheet.name, weekKeys, !weekOn)}
                                      aria-label={`Include every line in ${weekName}`}
                                      className="h-4 w-4 rounded border-stone-300 accent-stone-900"
                                    />
                                  </td>
                                  <td colSpan={6} className="px-3 py-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-xs font-semibold text-stone-800">
                                        {week.key ? `Week ${weekLabel(week.key)}` : 'Unscheduled'}
                                      </span>
                                      <span className="text-[11px] text-stone-500">
                                        {week.lines.length} line{week.lines.length === 1 ? '' : 's'} · {weekUnits.toLocaleString('en-IN')} units
                                      </span>
                                      <select
                                        value=""
                                        onChange={(e) => {
                                          const v = e.target.value
                                          setPriorities(sheet.name, weekKeys, v === 'default' ? null : Number(v))
                                          e.target.value = ''
                                        }}
                                        aria-label={`Set priority for ${weekName}`}
                                        className="field ml-auto w-auto rounded-md px-1.5 py-1 text-xs"
                                      >
                                        <option value="">Priority for week…</option>
                                        {[1, 2, 3, 4, 5].map((p) => (
                                          <option key={p} value={p}>
                                            P{p}
                                          </option>
                                        ))}
                                        <option value="default">Reset to default</option>
                                      </select>
                                    </div>
                                  </td>
                                </tr>
                                {week.lines.map((l) => {
                            const on = !choice.excluded.has(l.key)
                            const overridden = l.key in choice.priorities
                            const priority = choice.priorities[l.key] ?? l.priority
                            return (
                              <tr key={l.key} className={`transition ${on ? 'hover:bg-stone-50/70' : 'opacity-40'}`}>
                                <td className="px-3 py-2">
                                  <input
                                    type="checkbox"
                                    checked={on}
                                    onChange={() => toggleLine(sheet.name, l.key)}
                                    aria-label={`Include ${l.title}`}
                                    className="h-4 w-4 rounded border-stone-300 accent-stone-900"
                                  />
                                </td>
                                <td className="max-w-[16rem] px-3 py-2">
                                  <p className="flex items-center gap-1.5 truncate font-medium text-stone-900" title={l.title}>
                                    <span className="truncate">{l.title}</span>
                                    {choice.departmentId &&
                                      alreadyOpenKeys([l], choice.departmentId, existingTasks ?? []).size > 0 && (
                                        <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide text-amber-800">
                                          open
                                        </span>
                                      )}
                                  </p>
                                  {l.styleRef && <p className="truncate font-mono text-[10px] text-stone-400">order {l.styleRef}</p>}
                                </td>
                                <td className="px-3 py-2 text-xs text-stone-500">{l.block}</td>
                                <td className="px-3 py-2 text-xs text-stone-600">
                                  <span className="block truncate">{l.buyer || '—'}</span>
                                </td>
                                <td className="px-3 py-2 tabular-nums font-medium text-stone-900">{l.quantity.toLocaleString('en-IN')}</td>
                                <td className="whitespace-nowrap px-3 py-2 text-xs tabular-nums text-stone-600">
                                  {fmtDate(l.plannedStart)}
                                  {l.plannedEnd && l.plannedEnd !== l.plannedStart && ` → ${fmtDate(l.plannedEnd)}`}
                                </td>
                                <td className="px-3 py-2">
                                  <span className="flex items-center gap-1.5">
                                    <select
                                      value={priority}
                                      onChange={(e) => setPriority(sheet.name, l.key, Number(e.target.value))}
                                      aria-label={`Priority for ${l.title}`}
                                      title="Priority: 1 is the most urgent. Defaults to the deadline rank; change it here if this line matters more or less."
                                      className={`field w-auto rounded-md px-1.5 py-1 text-xs font-semibold tabular-nums ${priorityField(overridden ? -1 : priority)}`}
                                    >
                                      {[1, 2, 3, 4, 5].map((p) => (
                                        <option key={p} value={p}>
                                          P{p}
                                        </option>
                                      ))}
                                    </select>
                                    {overridden && (
                                      <button
                                        type="button"
                                        onClick={() => resetPriority(sheet.name, l.key)}
                                        className="text-[10px] font-medium text-brand-700 hover:underline"
                                        aria-label={`Reset priority for ${l.title} to P${l.priority}`}
                                      >
                                        reset
                                      </button>
                                    )}
                                  </span>
                                </td>
                              </tr>
                            )
                                })}
                              </Fragment>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </article>
                )
              })}
            </div>
          </section>

          {/* 3. Create */}
          <section className="card animate-rise sticky bottom-4 z-20 flex flex-wrap items-center gap-3 px-4 py-3 shadow-lift">
            <span className="grid h-5 w-5 place-items-center rounded-full bg-stone-900 text-[10px] font-bold text-white">3</span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-stone-900">Create {selectedLines.length} task{selectedLines.length === 1 ? '' : 's'}</p>
              <p className="text-[11px] text-stone-500">
                {selectedLines.length > 0
                  ? `${totalUnits.toLocaleString('en-IN')} units across ${readySheets} sheet${readySheets === 1 ? '' : 's'}. Past-due plan dates are moved onto a fresh five-workday window.`
                  : 'Pick a department for at least one sheet with included lines.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void onCreate()}
              disabled={busy || selectedLines.length === 0}
              className="btn btn-primary ml-auto"
            >
              {busy ? (
                <>
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" /> Creating…
                </>
              ) : (
                <>
                  <Icon name="check" size={14} /> Create tasks
                </>
              )}
            </button>
          </section>

          {result && (
            <div
              className={`animate-pop rounded-xl border px-4 py-3 text-sm ${
                result.failed.length === 0
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
              role="status"
            >
              <p className="flex items-center gap-1.5 font-medium">
                <Icon name={result.failed.length === 0 ? 'checkCircle' : 'alert'} size={15} />
                Created {result.created} task{result.created === 1 ? '' : 's'}
                {result.failed.length > 0 && `, then stopped`}.
              </p>
              {result.failed.length > 0 && (
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs">
                  {result.failed.slice(0, 8).map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                  {result.failed.length > 8 && <li>…and {result.failed.length - 8} more.</li>}
                </ul>
              )}
              {result.created > 0 && (
                <Link to="/" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold underline">
                  View them on the dashboard <Icon name="arrowRight" size={12} />
                </Link>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
