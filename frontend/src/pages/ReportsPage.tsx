import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { DeskPager, DeskSearch, DeskTools, pageSize } from '../components/DeskTools'
import { ArticleLabel, Eta } from '../components/TaskPanel'
import { Icon } from '../components/icons'
import { LoadingBlock, PageHeader } from '../components/ui'
import { matchesArticle, useTaskDesk } from '../hooks/useTaskDesk'
import { ageingFromArticle } from '../production/ageing'
import { packingReadiness } from '../production/packing'
import { buildReport, reportRows, toCsv, REPORT_COLUMNS } from '../production/report'
import type { EngineArticle } from '../production/engineClient'
import { MonthWeekBoard, type WeekFilter } from '../components/MonthWeekBoard'
import { PoTrackerBoard } from '../components/PoTrackerBoard'
import { articleEtas, poEtas } from '../production/tracker'
import { articleWeekStart, poKeyOf, weekLabel, type MonthWeekBasis } from '../production/monthWeek'

function issues(a: EngineArticle) {
  const flags = []
  if (ageingFromArticle(a).exOverdue) flags.push('Ex-factory overdue')
  if (a.discrepancy && a.discrepancy.kind !== 'ok') flags.push(`WH ${a.discrepancy.kind}`)
  if (packingReadiness(a) === 'short') flags.push('Packing short')
  if (a.coverage?.status === 'missing' || a.coverage?.status === 'partial') flags.push(`Trims ${a.coverage.status}`)
  if (a.bom_match && a.bom_match !== 'unique') flags.push(`BOM ${a.bom_match}`)
  if (a.master_match === 'missing') flags.push('Master missing')
  return flags
}

const quantities = ['cutting','sewing','checking','packed','goods_ready','shipped'] as const

function ProductionLine({ article }: { article:EngineArticle }) {
  return <dl className="grid grid-cols-3 gap-x-3 gap-y-2 text-xs tabular-nums">
    {quantities.map(stage => {
      const qty = article[stage] ?? (stage === 'cutting' || stage === 'sewing' || stage === 'checking' ? article.stages?.[stage]?.qty : null)
      return <div key={stage}>
        <dt className="text-stone-600 first-letter:uppercase">{stage === 'goods_ready' ? 'Ready' : stage}</dt>
        <dd className="font-semibold">{qty?.toLocaleString() ?? '—'}</dd>
      </div>
    })}
  </dl>
}

export function ReportsPage() {
  const desk = useTaskDesk()
  const { articles, tasks, live } = desk
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [offset, setOffset] = useState(0)
  const [basis, setBasis] = useState<MonthWeekBasis>('pp')
  const [weekFilter, setWeekFilter] = useState<WeekFilter | null>(null)
  const [poFilter, setPoFilter] = useState<string | null>(null)
  const report = useMemo(() => buildReport(articles, tasks.filter(t => desk.articleMap.has(t.article_id))), [articles, tasks, desk.articleMap])
  const etas = useMemo(() => ({ byPo: poEtas(articles, tasks), byArticle: articleEtas(tasks) }), [articles, tasks])
  const lines = useMemo(() => articles.map(a => ({ article:a, flags:issues(a), age:ageingFromArticle(a) })), [articles])
  const visible = lines.filter(({article, flags, age}) => {
    if (!matchesArticle(article, search)) return false
    if (weekFilter && articleWeekStart(article, weekFilter.basis) !== weekFilter.start) return false
    if (poFilter && poKeyOf(article) !== poFilter) return false
    switch (filter) {
      case 'all': return true
      case 'exceptions': return flags.length > 0
      case 'overdue': return age.exOverdue
      case 'packing': return packingReadiness(article) === 'short'
      case 'warehouse': return !!article.discrepancy && article.discrepancy.kind !== 'ok'
      case 'draft': case 'released': return desk.byArticle.get(article.id)?.some(t => t.status === filter)
      default: return age.bucket === filter
    }
  })
  const page = Math.min(offset, Math.max(0, Math.ceil(visible.length / pageSize)-1))
  function apply(value:string) { setFilter(value); setWeekFilter(null); setPoFilter(null); setOffset(0) }
  function exportCsv() {
    const rows = reportRows(visible.map(line => line.article), tasks)
    const url = URL.createObjectURL(new Blob([toCsv(rows, REPORT_COLUMNS)], { type:'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `atlas-report-${new Date().toISOString().slice(0,10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }
  const metrics = [
    ['all', 'Running articles', report.articles.total],
    ['overdue', 'Ex-factory overdue', lines.filter(l => l.age.exOverdue).length],
    ['warehouse', 'WH discrepancies', report.warehouse.missing + report.warehouse.zero + report.warehouse.shortfall],
    ['packing', 'Packing short', report.packing.short],
    ['draft', 'Draft tasks', desk.ready ? report.tasks.draft : null],
    ['released', 'Released tasks', desk.ready ? report.tasks.released : null],
  ] as const
  return <div className="mx-auto max-w-7xl">
    <PageHeader icon="activity" title="Production report" description="Check the production line and assign follow-up work by article."
      actions={<>
        <Link className="btn btn-ghost min-h-11" to="/tasks">View tasks</Link>
        <button className="btn btn-primary min-h-11" onClick={exportCsv} disabled={!visible.length || !desk.ready}>Export CSV</button>
      </>} />
    <div className="space-y-4">
      <DeskTools desk={desk} />
      {!live.data && !live.error && <LoadingBlock />}
      {live.data && <>
        <section className="card overflow-hidden" aria-label="Production overview">
          <h2 className="px-4 py-3 text-sm font-semibold">All running articles <span className="ml-2 font-normal text-stone-600">{live.data.as_of?.slice(0,10)}</span></h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6">
            {metrics.map(([key,label,value]) => <button key={key} disabled={value == null} aria-pressed={filter === key}
              className={`flex flex-col justify-between gap-1 border-b-2 p-4 text-left hover:bg-paper ${filter === key ? 'border-brand-500 bg-brand-50' : 'border-transparent'}`}
              onClick={() => apply(key)}>
              <span className="text-xs font-medium text-stone-600">{label}</span>
              <span className={`text-2xl font-semibold tracking-tight tabular-nums ${key === 'overdue' && value ? 'text-rose-700' : ''}`}>{value?.toLocaleString() ?? '—'}</span>
            </button>)}
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-stone-200 px-4 py-2 text-xs tabular-nums">
            <span className="font-semibold">PP age</span>
            {Object.entries(report.ageing).map(([key,n]) => <button key={key} aria-pressed={filter === key}
              className={`min-h-10 hover:underline ${filter === key ? 'font-semibold text-brand-800 underline' : 'text-stone-600'}`} onClick={() => apply(key)}>
              {key === 'missing_pp' ? 'Missing PP' : `${key} days`} <strong className="ml-1 text-stone-900">{n.toLocaleString()}</strong>
            </button>)}
            <details className="basis-full border-t border-stone-100 text-stone-700">
              <summary className="cursor-pointer py-3 font-medium">Production breakdown</summary>
              <div className="grid gap-3 pb-3 leading-5 sm:grid-cols-2">
                <p>Started: cutting {report.stages.cutting} · sewing {report.stages.sewing} · checking {report.stages.checking}</p>
                <p>Warehouse: missing {report.warehouse.missing} · zero {report.warehouse.zero} · shortfall {report.warehouse.shortfall}</p>
                <p>Trims: BOM missing {report.trims.bom_missing} · ambiguous {report.trims.bom_ambiguous} · master missing {report.trims.master_missing}</p>
                <p>Articles with packed quantity {report.articles.packed} · shipped quantity {report.articles.shipped} · ready to pack {report.packing.ready_to_pack}</p>
              </div>
            </details>
          </div>
        </section>
        <section className="card p-4" aria-label="Month and week">
          <MonthWeekBoard articles={articles} basis={basis}
            onBasisChange={(b) => { setBasis(b); setWeekFilter(null) }}
            activeWeek={weekFilter}
            onPickWeek={(w) => setWeekFilter((prev) => prev && prev.basis === w.basis && prev.start === w.start ? null : w)}
            activePo={poFilter}
            onPickPo={(k) => setPoFilter((prev) => prev === k ? null : k)} />
          {(weekFilter || poFilter) && <p role="status" className="mt-3 flex flex-wrap items-center gap-2 text-xs text-stone-700">
            {weekFilter && <span className="inline-flex items-center gap-2">Showing week {weekFilter.start ? weekLabel(weekFilter.start) : 'No date'} ({weekFilter.basis === 'pp' ? 'PP date' : 'Ex-factory date'})
              <button className="font-semibold underline underline-offset-4" onClick={() => setWeekFilter(null)}>Clear week</button></span>}
            {poFilter && <span className="inline-flex items-center gap-2">Showing PO {poFilter.split('|')[1] || 'No PO'}
              <button className="font-semibold underline underline-offset-4" onClick={() => setPoFilter(null)}>Clear PO</button></span>}
          </p>}
        </section>
        <section className="card p-4" aria-label="PO tracker">
          <PoTrackerBoard articles={articles} initialPo={poFilter} limit={8} etas={etas} />
        </section>
        <section className="card overflow-hidden" aria-label="Article report">
          <div className="flex flex-col gap-3 border-b border-stone-200 p-4 md:flex-row md:items-center">
            <DeskSearch label="Search buyer, PO or article" value={search} change={v => { setSearch(v); setOffset(0) }} />
            <select aria-label="Filter articles" className="field min-h-11 md:w-auto" value={filter} onChange={e => apply(e.target.value)}>
              <option value="exceptions">All exceptions</option>
              {metrics.map(([key,label,value]) => <option key={key} value={key} disabled={value == null}>{key === 'all' ? 'All articles' : label}</option>)}
              {Object.keys(report.ageing).map(k => <option key={k} value={k}>{k === 'missing_pp' ? 'Missing PP' : `PP age: ${k} days`}</option>)}
            </select>
            <span className="text-xs font-medium tabular-nums text-stone-600">{visible.length.toLocaleString()} of {articles.length.toLocaleString()} articles</span>
          </div>
          <div className="hidden grid-cols-[1fr_1.25fr_1fr_1fr] gap-5 bg-stone-50 px-5 py-3 text-xs font-semibold text-stone-600 lg:grid">
            <span>Article / PO</span><span>Production quantities</span><span>Readiness / dates</span><span>Tasks / ETA</span>
          </div>
          <ul className="divide-y divide-stone-200">
            {visible.slice(page*pageSize,(page+1)*pageSize).map(({article:a, flags, age},i) => <li key={`${a.id}-${i}`} className="grid items-start gap-4 p-5 text-sm hover:bg-paper/50 sm:grid-cols-2 lg:grid-cols-[1fr_1.25fr_1fr_1fr] lg:gap-5">
              <div className="min-w-0"><ArticleLabel article={a} id={a.id} /><p className="mt-2 text-xs text-stone-600">Ordered: {a.ordered?.toLocaleString() ?? '—'}</p></div>
              <ProductionLine article={a} />
              <div className="text-xs leading-5 text-stone-600">
                <p className="font-semibold text-stone-900 first-letter:uppercase">{packingReadiness(a).replaceAll('_',' ')}</p>
                <p>{age.days == null ? 'Missing PP' : `PP age: ${age.days}d`} · Ex: {a.ex_factory ?? a.ex ?? '—'}</p>
                {flags.map(flag => <p key={flag} className="font-medium text-rose-700">{flag}</p>)}
              </div>
              <div className="space-y-2 text-xs">
                {desk.byArticle.get(a.id)?.map(t => <div key={t.id} className="break-words">
                  <p className="font-semibold capitalize">{t.department} · <span className={t.status === 'draft' ? 'text-brand-800' : 'text-emerald-700'}>{t.status}</span></p>
                  <p>{t.assignee_name || 'Unassigned'}</p><Eta value={t.eta} />
                  {desk.canManage && t.status === 'draft' && <button className="block min-h-10 font-semibold text-brand-800 underline underline-offset-4 hover:text-stone-900" onClick={() => desk.open(a.id,t)}>Review {t.department} draft</button>}
                </div>)}
                {desk.canManage ? <button className="btn btn-ghost min-h-11" aria-label={`Create task for ${a.article || a.id}`} onClick={() => desk.open(a.id)}><Icon name="plus" size={14}/>Create task</button>
                  : !desk.byArticle.has(a.id) && <span className="text-stone-500">{desk.ready ? 'No tasks' : '—'}</span>}
              </div>
            </li>)}
          </ul>
          {!visible.length && <div className="p-8 text-center text-sm text-stone-600">No articles match this view. <button className="font-semibold underline" onClick={() => {setSearch(''); setWeekFilter(null); setPoFilter(null); apply('all')}}>Clear filters</button></div>}
          <DeskPager count={visible.length} page={page} change={setOffset} />
        </section>
      </>}
    </div>
  </div>
}
