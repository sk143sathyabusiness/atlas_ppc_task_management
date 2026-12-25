import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useDepartments } from '../hooks/useDepartments'
import { useMyPermissions } from '../hooks/usePermissions'
import { useProfiles } from '../hooks/useProfiles'
import { readProduction, type Article } from '../production/import'
import { parseWorkbook, type PlanLine } from '../lib/planImport'
import { readPlanFile } from '../lib/planFile'
import { isPlanFile } from '../lib/planFile'
import { localDay } from '../production/model'
import { supabase } from '../lib/supabase'
import { Icon } from '../components/icons'
import { PageHeader } from '../components/ui'

type UploadedFile = {
  key: string
  label: string
  accept: string
  file: File | null
  data: unknown
  error: string | null
}

const FILE_SLOTS: UploadedFile[] = [
  { key: 'meeting', label: 'Meeting File', accept: '.xlsx', file: null, data: null, error: null },
  { key: 'plan', label: 'Factory Plan', accept: '.xlsx,.xlsb,.csv', file: null, data: null, error: null },
  { key: 'trims', label: 'Trims File', accept: '.xlsx,.csv', file: null, data: null, error: null },
  { key: 'release', label: 'Release File', accept: '.xlsx,.csv', file: null, data: null, error: null },
]

export function ImportPlanPage() {
  const { has } = useMyPermissions()
  const { data: departments } = useDepartments()
  const { data: profiles } = useProfiles()
  const [files, setFiles] = useState<UploadedFile[]>(FILE_SLOTS.map(f => ({ ...f })))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [articles, setArticles] = useState<Article[]>([])
  const [calculated, setCalculated] = useState<{title:string; buyer:string; po:string; quantity:number; department_id:string; planned_start:string|null; planned_end:string|null; priority:number}[]>([])
  const [result, setResult] = useState<{created:number; failed:string[]}|null>(null)

  const canManage = has('tasks.create')

  function onFileChange(index: number, e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null
    setFiles(prev => {
      const next = [...prev]
      next[index] = { ...next[index], file, error: null, data: null }
      return next
    })
    e.target.value = ''
  }

  function clearFile(index: number) {
    setFiles(prev => {
      const next = [...prev]
      next[index] = { ...next[index], file: null, data: null, error: null }
      return next
    })
  }

  async function processFiles() {
    setError('')
    setBusy(true)
    setArticles([])
    setCalculated([])
    setResult(null)

    try {
      const meeting = files.find(f => f.key === 'meeting')
      const plan = files.find(f => f.key === 'plan')

      if (!meeting?.file) throw new Error('Meeting file is required')

      // 1. Parse meeting file → articles with warehouse data
      const parsed = await readProduction(meeting.file, plan?.file ?? undefined)
      setArticles(parsed.lines)

      // 2. Parse factory plan → plan lines with dates
      let planParsed: PlanLine[] = []
      if (plan?.file && isPlanFile(plan.file)) {
        const sheets = await readPlanFile(plan.file)
        const parsedPlan = parseWorkbook(sheets, { today: new Date() })
        planParsed = parsedPlan.lines
      }

      // 3. Parse trims file → trim requirements per article
      // (Trims data is matched per-article in the production detail view)

      // 4. Parse release file → additional production data
      // (Release data is applied via the trip release flow)

      // 4. Calculate tasks from articles + plan lines
      const deptByName = new Map((departments ?? []).map(d => [d.name.toLowerCase(), d.id]))
      const planByPo = new Map<string, PlanLine[]>()
      for (const pl of planParsed) {
        const key = `${pl.buyer}|${pl.order}`.toUpperCase()
        const arr = planByPo.get(key) ?? []
        arr.push(pl)
        planByPo.set(key, arr)
      }

      const today = localDay()
      const calc = parsed.lines.map(article => {
        const planKey = `${article.buyer}|${article.po}`.toUpperCase()
        const candidates = planByPo.get(planKey) ?? []
        const bestPlan = candidates[0]
        const deptId = deptByName.get('cutting') ?? (departments?.[0]?.id ?? '')
        const quantity = article.ordered ?? 0
        const planned_start = bestPlan?.plannedStart ?? today
        const planned_end = bestPlan?.plannedEnd ?? article.ex ?? null
        const priority = bestPlan ? bestPlan.priority : 3

        return {
          title: `${article.po} · ${article.designNo} ${article.design} · ${article.process}`,
          buyer: article.buyer,
          po: article.po,
          quantity,
          department_id: deptId,
          planned_start,
          planned_end,
          priority,
        }
      })

      setCalculated(calc)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Processing failed')
    } finally {
      setBusy(false)
    }
  }

  async function saveAll() {
    if (calculated.length === 0) return
    setBusy(true)
    setError('')
    setResult(null)

    try {
      const me = profiles?.[0]
      if (!me) throw new Error('No user profile found')

      // Create production lines from articles + save as tasks
      let created = 0
      const failed: string[] = []

      for (const c of calculated) {
        try {
          // Create production line via production_apply RPC
          const { error: rpcError, data: lineId } = await supabase.rpc('production_apply', {
            cmd: {
              request: crypto.randomUUID(),
              op: 'import',
              identity: JSON.stringify([c.po, c.buyer]),
              data: {
                buyer: c.buyer,
                po: c.po,
                identity_key: JSON.stringify([c.po, c.buyer]),
                ordered: c.quantity,
                pp: c.planned_start,
                ex: c.planned_end,
                designNo: '',
                design: '',
                article: '',
                product: '',
                size: '',
                colour: '',
                process: '',
              },
              version: 1,
            },
          })
          if (rpcError) {
            failed.push(`${c.po}: ${rpcError.message}`)
            continue
          }

          // Create task linked to production line
          const { error: taskError } = await supabase.from('tasks').insert({
            title: c.title,
            style_ref: c.po,
            quantity: c.quantity,
            department_id: c.department_id,
            created_by: me.id,
            priority: c.priority,
            planned_start: c.planned_start,
            planned_end: c.planned_end,
            production_line_id: lineId,
          })
          if (taskError) {
            failed.push(`${c.po}: ${taskError.message}`)
            continue
          }
          created++
        } catch (err) {
          failed.push(`${c.po}: ${err instanceof Error ? err.message : 'Unknown error'}`)
        }
      }

      setResult({ created, failed })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed')
    } finally {
      setBusy(false)
    }
  }

  const readyCount = files.filter(f => f.file).length

  if (!canManage) {
    return (
      <div className="mx-auto max-w-xl">
        <PageHeader icon="layers" eyebrow="Planning" title="Import Plan (4-File)" description="You do not have the “Create task” right." />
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
        title="Import Plan — 4 File Upload"
        description="Upload Meeting File, Factory Plan, Trims File and Release File. After all four are uploaded, tasks are calculated from PO/design identity and ready to create."
        actions={
          <Link to="/" className="btn btn-ghost btn-sm">
            <Icon name="chevronLeft" size={13} /> Dashboard
          </Link>
        }
      />

      {/* 1. File uploads */}
      <section className="card animate-enter">
        <div className="flex items-center gap-2 border-b border-divider px-4 py-3">
          <span className="grid h-5 w-5 place-items-center rounded-lg bg-stone-900 text-[10px] font-bold text-white">1</span>
          <h2 className="text-sm font-semibold text-stone-900">Upload four files</h2>
          <span className={`ml-auto text-[11px] ${readyCount === 4 ? 'text-emerald-600 font-semibold' : 'text-stone-400'}`}>
            {readyCount} of 4 uploaded
          </span>
        </div>
        <div className="p-4 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
          {files.map((slot, i) => {
            const hasFile = !!slot.file
            return (
              <div key={slot.key} className="flex flex-col gap-2">
                <label className="text-xs font-medium text-stone-600 uppercase tracking-wider">{slot.label}</label>
                <div className={`relative group flex items-center gap-2 rounded-xl border border-stone-200 bg-stone-50/50 transition-colors hover:border-stone-400 hover:bg-stone-100 ${hasFile ? 'border-emerald-500 bg-emerald-50' : ''}`}>
                  <input
                    type="file"
                    accept={slot.accept}
                    onChange={e => onFileChange(i, e)}
                    className="sr-only"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const input = document.createElement('input')
                      input.type = 'file'
                      input.accept = slot.accept
                      input.onchange = (e: Event) => onFileChange(i, e as unknown as React.ChangeEvent<HTMLInputElement>)
                      input.click()
                    }}
                    className="flex-1 text-left text-sm text-stone-700 hover:underline"
                  >
                    {slot.file?.name ?? `Choose ${slot.label.toLowerCase()}`}
                  </button>
                  {hasFile && (
                    <button
                      type="button"
                      onClick={() => clearFile(i)}
                      className="text-emerald-600 hover:text-emerald-800 text-xs"
                      title="Remove"
                    >
                      <Icon name="x" size={12} />
                    </button>
                  )}
                  <span className="text-[10px] ${hasFile ? 'text-emerald-600' : 'text-stone-400'}">
                    {slot.accept}
                  </span>
                </div>
                {slot.error && <p className="text-[10px] text-emerald-600">{slot.error}</p>}
              </div>
            )
          })}
        </div>
        {error && (
          <p className="mt-3 flex items-start gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">
            <Icon name="alert" size={14} className="mt-0.5 shrink-0" /> {error}
          </p>
        )}
        <div className="p-3 border-t border-divider">
          <button
            type="button"
            onClick={processFiles}
            disabled={busy || readyCount !== 4}
            className={`btn w-full ${busy || readyCount !== 4 ? 'opacity-50 pointer-events-none' : 'btn-primary'}`}
          >
            {busy ? 'Calculating…' : readyCount === 4 ? 'Calculate tasks from 4 files' : 'Upload all 4 files first'}
          </button>
        </div>
      </section>

      {/* 2. Calculation preview */}
      {calculated.length > 0 && (
        <>
          <section className="card animate-enter">
            <div className="flex items-center justify-between border-b border-divider px-4 py-3">
              <span className="grid h-5 w-5 place-items-center rounded-lg bg-stone-900 text-[10px] font-bold text-white">2</span>
              <h2 className="text-sm font-semibold text-stone-900">Calculated tasks</h2>
              <span className="text-[11px] text-stone-400">{calculated.length} tasks from {articles.length} articles</span>
            </div>
            <div className="overflow-x-auto p-4">
              <table className="w-full whitespace-nowrap text-sm">
                <thead className="bg-stone-100 text-xs text-stone-600">
                  <tr>
                    {['PO / design','Buyer','Qty','Dept','Start','End','P'].map((h, i) => <th key={i} className="px-3 py-3 first:text-left">{h}</th>)}
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 bg-stone-50">
                  {calculated.map(c => {
                    const dept = departments?.find(d => d.id === c.department_id)
                    const priorityClass = c.priority === 1 ? 'bg-rose-100 text-rose-700' :
                      c.priority === 2 ? 'bg-amber-100 text-amber-700' :
                      c.priority === 3 ? 'bg-brand-100 text-brand-700' :
                      'bg-stone-100 text-stone-700'
                    return (
                      <tr key={c.po} className="hover:bg-stone-100 transition-colors">
                        <td className="px-3 py-2 text-left font-medium">{c.po} · {c.buyer}</td>
                        <td className="px-3 py-2 text-xs text-stone-600">{c.buyer}</td>
                        <td className="px-3 py-2 tabular-nums">{c.quantity.toLocaleString('en-IN')}</td>
                        <td className="px-3 py-2 text-xs">{dept?.name ?? '—'}</td>
                        <td className="px-3 py-2 text-xs text-stone-600">{c.planned_start ?? '—'}</td>
                        <td className="px-3 py-2 text-xs text-stone-600">{c.planned_end ?? '—'}</td>
                        <td className="px-3 py-2">
                          <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${priorityClass}`}>P{c.priority}</span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {calculated.length > 0 && (
                <div className="mt-4 text-sm text-stone-500">
                  <p>Priority levels: <span className="text-rose-600 font-semibold">P1 = Urgent</span>, <span className="text-amber-600 font-semibold">P2 = High</span>, <span className="text-brand-600 font-semibold">P3 = Normal</span></p>
                </div>
              )}
            </div>
          </section>

          {/* 3. Create */}
          <section className="card animate-enter sticky bottom-4 z-20 flex flex-wrap items-center gap-3 px-4 py-3 shadow-lift">
            <span className="grid h-5 w-5 place-items-center rounded-lg bg-stone-900 text-[10px] font-bold text-white">3</span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-stone-900">Create {calculated.length} task{calculated.length === 1 ? '' : 's'}</p>
              <p className="text-[11px] text-stone-500">
                Production lines and tasks will be created from the calculated data above.
              </p>
            </div>
            <button
              type="button"
              onClick={saveAll}
              disabled={busy || calculated.length === 0}
              className={`btn w-auto ${busy || calculated.length === 0 ? 'opacity-50 pointer-events-none' : 'btn-primary'}`}
            >
              {busy ? 'Creating…' : 'Create tasks'}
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
                {result.failed.length > 0 && `, ${result.failed.length} failed`}.
              </p>
              {result.failed.length > 0 && (
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs">
                  {result.failed.slice(0, 8).map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                  {result.failed.length > 8 && <li>…and {result.failed.length - 8} more.</li>}
                </ul>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}