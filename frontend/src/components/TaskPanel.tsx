import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { departments, matchesArticle, type TaskDesk } from '../hooks/useTaskDesk'
import type { EngineArticle } from '../production/engineClient'
import { resolveAssignee } from '../production/resolve'
import { releaseAssignment, saveAssignment, listStaff, type Assignment } from '../production/tasks'
import { notifyEvent, taskReleasedEventKey } from '../production/notify'
import { Icon } from './icons'

export function ArticleLabel({ article, id }: { article?: EngineArticle; id: string }) {
  if (!article) return <span className="break-all font-medium">{id}</span>
  return <span className="block min-w-0 break-words">
    <strong className="block font-semibold text-stone-900">{article.article || article.design || id}</strong>
    <span className="block text-xs leading-5 text-stone-600">{[article.buyer, article.po, article.design_no, article.colour, article.size, article.process].filter(Boolean).join(' · ')}</span>
  </span>
}

export function Eta({ value }: { value?: string | null }) {
  if (!value) return <span className="text-stone-500">No ETA</span>
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format()
  const late = value < today
  return <time dateTime={value} className={`tabular-nums ${late ? 'font-medium text-rose-700' : 'text-stone-700'}`}>
    {new Date(`${value}T00:00:00Z`).toLocaleDateString('en-GB', { day:'numeric', month:'short', year:'numeric', timeZone:'UTC' })}
    {late ? ' · Past ETA' : value === today ? ' · Today' : ''}
  </time>
}

function ArticlePicker({ desk, choose }: { desk: TaskDesk; choose: (id: string) => void }) {
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(30)
  const matches = desk.articles.filter(a => matchesArticle(a, search))
  return <div className="space-y-3 p-5">
    <label className="block text-sm font-medium">Find an article
      <input type="search" className="field mt-2 min-h-11" placeholder="Buyer, PO, article, colour or size" value={search}
        onChange={e => { setSearch(e.target.value); setLimit(30) }} />
    </label>
    <p className="text-xs text-stone-600" role="status">{matches.length ? `${matches.length.toLocaleString()} matches` : 'No matching articles. Try another PO or buyer.'}</p>
    <ul className="divide-y divide-stone-200">
      {matches.slice(0,limit).map((a,i) => <li key={`${a.id}-${i}`}>
        <button className="flex w-full items-center justify-between gap-3 rounded-lg p-3 text-left text-sm hover:bg-brand-50" onClick={() => choose(a.id)}>
          <ArticleLabel article={a} id={a.id} /><Icon name="chevronRight" size={16} />
        </button>
      </li>)}
    </ul>
    {matches.length > limit && <button className="btn btn-ghost w-full" onClick={() => setLimit(limit+30)}>Show more articles</button>}
  </div>
}

export function TaskPanel({ desk }: { desk: TaskDesk }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [articleId, setArticleId] = useState(desk.panel?.articleId)
  const [review, setReview] = useState(desk.panel?.review)
  const [editing, setEditing] = useState(desk.panel?.review)
  const [department, setDepartment] = useState(review?.department ?? 'cutting')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const article = articleId ? desk.articleMap.get(articleId) : undefined
  const existing = desk.byArticle.get(articleId ?? '')?.find(t => t.department === department)
  const staff = useQuery({ queryKey:['ppc-staff', desk.profile?.id], queryFn:listStaff, enabled: !review, retry:false })

  useEffect(() => {
    const node = dialog.current!
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    if (node.showModal) node.showModal()
    else node.open = true
    return () => { node.close?.(); document.body.style.overflow = overflow }
  }, [])

  async function checkDraft(expected?: Assignment) {
    const result = await desk.query.refetch()
    if (result.error) throw new Error('Could not check the latest task. Please retry.')
    const current = result.data?.find(t => t.article_id === articleId && t.department === department)
    if (current?.id !== expected?.id || current?.updated_at !== expected?.updated_at || current?.status === 'released') {
      throw new Error('This task changed. Close the panel and review the latest version.')
    }
  }

  async function save(input: Parameters<typeof saveAssignment>[0], original?: Assignment) {
    setBusy(true); setError('')
    try {
      await checkDraft(original)
      const id = await saveAssignment(input)
      const result = await desk.query.refetch()
      const task = result.data?.find(t => t.id === id)
      if (result.error || !task) throw new Error('Draft saved. Refresh tasks to review the saved assignment.')
      setReview(task); setSaved(true)
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save this draft. Check your access and try again.') }
    finally { setBusy(false) }
  }

  async function release(task: Assignment) {
    setBusy(true); setError('')
    try {
      await checkDraft(task)
      await releaseAssignment(task.id)
      const article = desk.articleMap.get(task.article_id)
      void notifyEvent('task_released', taskReleasedEventKey(task.id), {
        assignment_id: task.id,
        article_id: task.article_id,
        article: article?.article,
        po: article?.po,
        buyer: article?.buyer,
        department: task.department,
        assignee_name: task.assignee_name,
        eta: task.eta,
        factory: task.factory,
        location: task.location,
        note: task.note,
      })
      const result = await desk.query.refetch()
      desk.close(result.error ? 'Task released. Refresh to see the latest status.' : 'Task released.')
    } catch (e) { setError(e instanceof Error ? e.message : 'Release failed. Try again.') }
    finally { setBusy(false) }
  }

  return <dialog ref={dialog} aria-labelledby="task-panel-title" onCancel={e => { e.preventDefault(); if (!busy) desk.close() }}
    className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-lg bg-white text-stone-900 shadow-lift backdrop:bg-stone-950/35">
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
        <h2 id="task-panel-title" className="text-xl font-semibold tracking-tight">{review ? 'Review task' : 'Create task'}</h2>
        <button aria-label="Close task panel" className="btn btn-ghost size-11" disabled={busy} onClick={() => desk.close()}><Icon name="x" /></button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto" key={articleId ?? 'picker'}>
        {articleId ? <>
          <div className="flex items-start justify-between gap-4 bg-paper px-5 py-4 text-sm">
            <div className="min-w-0"><ArticleLabel article={article} id={articleId} />
              {article && <p className="mt-2 text-xs text-stone-600">Ordered: {article.ordered?.toLocaleString() ?? 'Unknown'} · Ex-factory: {article.ex_factory ?? article.ex ?? 'Not set'}</p>}
            </div>
            {!review && !editing && <button className="btn btn-ghost" disabled={busy} onClick={() => { setArticleId(undefined); setError('') }}>Change</button>}
          </div>
          {review ? <div className="space-y-5 p-5 text-sm">
            <p role="status" className="rounded-lg bg-brand-50 p-3 text-brand-900">{saved ? 'Draft saved. ' : ''}Check the assignment before releasing it.</p>
            <dl className="grid grid-cols-2 gap-5">
              <div><dt className="text-stone-600">Department</dt><dd className="font-semibold capitalize">{review.department}</dd></div>
              <div><dt className="text-stone-600">ETA</dt><dd><Eta value={review.eta} /></dd></div>
              <div><dt className="text-stone-600">Factory / location</dt><dd className="break-words">{review.factory || '—'} / {review.location || '—'}</dd></div>
              <div><dt className="text-stone-600">Assignee</dt><dd className="font-semibold">{review.assignee_name || 'Unassigned'}</dd>
                {review.resolution_path === 'hod_fallback' && <dd>Department HOD fallback</dd>}</div>
              {review.note && <div className="col-span-2"><dt className="text-stone-600">Note</dt><dd className="whitespace-pre-wrap break-words">{review.note}</dd></div>}
            </dl>
            {!review.assignee_id && <p className="text-rose-700">Edit the draft to resolve an assignee before release.</p>}
            {!review.eta && <p className="text-rose-700">Add an ETA before release.</p>}
          </div> : <div className="space-y-5 p-5 text-sm font-medium">
            <label className="block">Department<select className="field mt-2 min-h-11 capitalize" value={department} disabled={busy || !!editing} onChange={e => { setDepartment(e.target.value); setError('') }}>
              {departments.map(d => <option key={d} value={d}>{d}</option>)}
            </select></label>
            {existing?.status === 'released' ? <p role="status">Already released to {existing.assignee_name || 'an assignee'}. Choose another department to create a new task.</p>
              : staff.isError ? <p role="alert">Unable to load staff. <button className="underline" onClick={() => void staff.refetch()}>Retry</button></p>
              : staff.data ? <AssignmentFields key={department} {...{ articleId, department, save, busy }} existing={editing ?? existing} staff={staff.data} /> : <p>Loading staff…</p>}
          </div>}
        </> : <ArticlePicker desk={desk} choose={setArticleId} />}
      </div>
      {error && <p role="alert" className="bg-rose-50 px-5 py-3 text-sm text-rose-800">{error}</p>}
      {articleId && <footer className="flex flex-wrap justify-end gap-3 border-t border-stone-200 p-5">
        {review ? <>
          <button className="btn btn-ghost min-h-11" disabled={busy} onClick={() => { setEditing(review); setReview(undefined); setSaved(false); setError('') }}>Edit draft</button>
          <button className="btn btn-primary min-h-11" disabled={busy || !review.assignee_id || !review.eta || review.status !== 'draft'} onClick={() => void release(review)}>{busy ? 'Releasing…' : 'Release task'}</button>
        </> : <button form="assignment-form" className="btn btn-primary min-h-11" disabled={!article || busy || !staff.isSuccess || existing?.status === 'released'}>{busy ? 'Saving…' : existing ? 'Update draft' : 'Save draft'}</button>}
      </footer>}
    </div>
  </dialog>
}

function AssignmentFields({ articleId, department, existing, staff, save, busy }: {
  articleId: string; department: string; existing?: Assignment; staff: Awaited<ReturnType<typeof listStaff>>
  save: (input: Parameters<typeof saveAssignment>[0], original?: Assignment) => Promise<void>; busy: boolean
}) {
  const [original] = useState(existing)
  const [factory, setFactory] = useState(existing?.factory ?? '')
  const [location, setLocation] = useState(existing?.location ?? '')
  const team = staff.filter(s => s.department === department)
  const resolution = resolveAssignee(staff, department, factory, location)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    if (!busy && factory.trim() && location.trim()) void save({article_id:articleId, department, factory:factory.trim(), location:location.trim(),
      eta:String(fields.get('eta')), note:String(fields.get('note'))}, original)
  }
  return <form id="assignment-form" onSubmit={submit}>
    <fieldset className="grid min-w-0 gap-5" disabled={busy}>
      {existing && <p className="text-brand-800">A draft exists for this department. Saving updates that draft.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <label>Factory<input className="field mt-2 min-h-11" required pattern=".*\S.*" list="ppc-factories" value={factory} onChange={e => setFactory(e.target.value)} /></label>
        <datalist id="ppc-factories">{[...new Set(team.map(s => s.factory))].map(f => <option key={f} value={f} />)}</datalist>
        <label>Location<input className="field mt-2 min-h-11" required pattern=".*\S.*" list="ppc-locations" value={location} onChange={e => setLocation(e.target.value)} /></label>
        <datalist id="ppc-locations">{[...new Set(team.filter(s => s.factory.toLowerCase() === factory.trim().toLowerCase()).map(s => s.location))].map(l => <option key={l} value={l} />)}</datalist>
      </div>
      <div className="flex items-center gap-3 rounded-xl bg-stone-50 p-4" aria-live="polite">
        <Icon name="user" size={20} />
        <div><p className="text-xs font-normal text-stone-600">{resolution.path === 'hod_fallback' ? 'Department HOD fallback' : 'Assignee'}</p>
          <p>{!factory.trim() || !location.trim() ? 'Enter factory and location' : resolution.assignee?.name ?? 'No matching employee or HOD'}</p></div>
      </div>
      <label>ETA<input className="field mt-2 min-h-11" name="eta" type="date" required defaultValue={original?.eta ?? ''} /></label>
      <label>Note<textarea name="note" className="field mt-2" rows={3} placeholder="Optional instructions for the assignee" defaultValue={original?.note ?? ''} /></label>
    </fieldset>
  </form>
}
