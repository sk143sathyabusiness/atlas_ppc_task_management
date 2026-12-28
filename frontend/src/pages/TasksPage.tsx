import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/icons'
import { LoadingBlock, PageHeader } from '../components/ui'
import { DeskTools, DeskSearch, DeskPager, pageSize } from '../components/DeskTools'
import { ArticleLabel, Eta } from '../components/TaskPanel'
import { departments, matchesArticle, useTaskDesk } from '../hooks/useTaskDesk'

export function TasksPage() {
  const desk = useTaskDesk()
  const [status, setStatus] = useState('draft')
  const [department, setDepartment] = useState('')
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const [showAll, setShowAll] = useState(false)
  const selected = desk.manager ? status : 'released'
  // Default to the current plan; earlier records stay reachable behind an explicit toggle.
  const planScoped = !!desk.live.data && !showAll
  const filtered = desk.tasks.filter(t => (!planScoped || desk.articleMap.has(t.article_id)) &&
    (!department || t.department === department) && (
    matchesArticle(desk.articleMap.get(t.article_id), search) ||
    [t.assignee_name,t.article_id,t.department,t.factory,t.location,t.note].join(' ').toLowerCase().includes(search.toLowerCase().trim())))
  const rows = filtered.filter(t => t.status === selected)
  const page = Math.min(offset, Math.max(0, Math.ceil(rows.length / pageSize) - 1))
  return <div className="mx-auto max-w-7xl">
    <PageHeader title="Production tasks" icon="checkCircle" description={desk.manager ? 'Review assignments and ETAs before releasing work to the floor.' : 'Released work and expected completion dates.'}
      actions={<>
        <Link to="/reports" className="btn btn-ghost min-h-11">Reports <Icon name="arrowRight" size={16} /></Link>
        {desk.canManage && <button className="btn btn-primary min-h-11" disabled={!desk.articles.length} onClick={() => desk.open()}><Icon name="plus" size={16}/>Create task</button>}
      </>} />
    <div className="space-y-4">
      <DeskTools desk={desk} />
      {desk.query.isPending ? <LoadingBlock /> : desk.ready && <section className="card overflow-hidden" aria-label="Assignments">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-200 p-4">
          <div className="flex gap-1 rounded-xl bg-stone-100 p-1">
            {(desk.manager ? ['draft','released'] : ['released']).map(s => <button key={s} aria-pressed={selected === s}
              className={`flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold ${selected === s ? 'bg-white shadow-sm' : 'text-stone-600 hover:text-stone-900'}`}
              onClick={() => { setStatus(s); setOffset(0) }}>
              {s === 'draft' ? 'Drafts' : 'Released'} <span className="text-xs tabular-nums text-stone-600">{filtered.filter(t => t.status === s).length}</span>
            </button>)}
          </div>
          <div className="flex w-full flex-col gap-2 sm:flex-row lg:max-w-lg">
            <DeskSearch label="Search article, PO or assignee" value={search} change={v => {setSearch(v); setOffset(0)}} />
            <select aria-label="Filter by department" className="field min-h-11 capitalize sm:w-auto" value={department} onChange={e => {setDepartment(e.target.value); setOffset(0)}}>
              <option value="">All departments</option>{departments.map(d => <option key={d}>{d}</option>)}
            </select>
            <button className="btn btn-ghost min-h-11 sm:w-auto" aria-pressed={showAll} onClick={() => { setShowAll(v => !v); setOffset(0) }}>
              {showAll ? 'Current plan only' : 'Show all records'}
            </button>
          </div>
        </div>
        <div className="hidden grid-cols-[1.6fr_1fr_1fr_1fr_6rem] gap-4 bg-stone-50 px-5 py-3 text-xs font-semibold text-stone-600 lg:grid">
          <span>Article / PO</span><span>Department / site</span><span>Assignee</span><span>ETA</span><span className="text-right">{selected === 'draft' ? 'Review' : 'Status'}</span>
        </div>
        <ul className="divide-y divide-stone-200">
          {rows.slice(page*pageSize, (page+1)*pageSize).map(t => <li key={t.id} className="grid grid-cols-2 items-center gap-4 px-5 py-4 text-sm hover:bg-paper/50 lg:grid-cols-[1.6fr_1fr_1fr_1fr_6rem]">
            <div className="col-span-2 min-w-0 lg:col-span-1"><ArticleLabel article={desk.articleMap.get(t.article_id)} id={t.article_id} />
              {t.note && <p className="mt-1 break-words text-xs text-stone-600">{t.note}</p>}
            </div>
            <div className="break-words"><span className="font-medium capitalize">{t.department}</span><p className="text-xs text-stone-600">{[t.factory,t.location].filter(Boolean).join(' / ')}</p></div>
            <div className="break-words">{t.assignee_name || <span className="text-rose-700">Unassigned</span>}{t.resolution_path === 'hod_fallback' && <p className="text-xs text-brand-800">HOD fallback</p>}</div>
            <span><span className="block text-xs text-stone-600 lg:hidden">ETA</span><Eta value={t.eta} /></span>
            {t.status === 'draft' ? <button className="btn btn-ghost min-h-11 justify-self-end" onClick={() => desk.open(t.article_id,t)}>Review</button>
              : <span className="justify-self-end text-xs font-semibold text-emerald-700">Released</span>}
          </li>)}
        </ul>
        {!rows.length && <div className="px-5 py-14 text-center">
          <Icon name="inbox" size={28} className="mx-auto mb-3 text-stone-500" />
          <h2 className="font-semibold">{search || department ? 'No matching tasks' : selected === 'draft' ? 'No drafts awaiting review' : 'No released tasks'}</h2>
          <p className="mt-1 text-sm text-stone-600">{search || department ? 'Change your search or department filter.' : selected === 'draft' ? 'Create a task here or choose an article in Reports.' : 'Tasks appear here after PPC releases them.'}</p>
        </div>}
        <DeskPager count={rows.length} page={page} change={setOffset} />
      </section>}
    </div>
  </div>
}
