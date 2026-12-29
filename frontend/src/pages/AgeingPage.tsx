import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveUpdate } from '../hooks/useLiveUpdate'
import { LiveBanner } from '../components/LiveBanner'
import { ageingFromArticle, type AgeBucket } from '../production/ageing'
import type { EngineArticle } from '../production/engineClient'
import { notifyEvent, ageingEventKey } from '../production/notify'

const BUCKETS: AgeBucket[] = ['0-7', '8-14', '15-30', '31+', 'missing_pp']

export function AgeingPage() {
  const live = useLiveUpdate()
  const [bucket, setBucket] = useState<AgeBucket | 'all'>('all')
  const [exOnly, setExOnly] = useState(false)
  const articlesRaw = (live.data?.articles ?? []) as EngineArticle[]
  const asOf = live.data?.as_of ?? null
  const articles = useMemo(() => articlesRaw.map((a) => ({ a, age: ageingFromArticle(a, asOf ?? undefined) })), [articlesRaw, asOf])
  useEffect(() => {
    for (const { a, age } of articles) {
      if (age.bucket === '31+' || age.bucket === 'missing_pp' || age.exOverdue) {
        void notifyEvent('ageing_breach', ageingEventKey(a.id), {
          article_id: a.id,
          buyer: a.buyer,
          po: a.po,
          article: a.article,
          bucket: age.bucket,
          ex_overdue: age.exOverdue,
          pp: a.pp,
          ex_factory: a.ex_factory ?? a.ex,
        })
      }
    }
  }, [articles])
  const rows = useMemo(() => articles.filter(({ age }) => (bucket === 'all' || age.bucket === bucket) && (!exOnly || age.exOverdue)), [articles, bucket, exOnly])

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-6 sm:px-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-stone-400">Production</p>
        <h1 className="mt-2 text-2xl font-semibold text-stone-900">Ageing</h1>
        <p className="mt-1 text-sm text-stone-500">PP-date ageing and ex-factory overdue (IST, read-only).</p>
        <Link to="/po-tracker?focus=ex" className="mt-1 inline-block text-sm font-medium text-brand-800 underline underline-offset-4">Open PO tracker (ex-factory)</Link>
      </div>
      <LiveBanner state={live.state} staleUpstream={live.staleUpstream} retryCount={live.retryCount} paused={live.paused} onRefresh={() => void live.manualRefresh()} intervalMs={live.intervalMs} onIntervalChange={live.setIntervalMs} />
      {live.error ? <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{live.error}</div> : null}
      <div className="flex flex-wrap gap-2">
        <button className={`rounded-full px-3 py-1.5 text-xs font-medium ${bucket==='all'?'bg-stone-900 text-white':'bg-stone-100 text-stone-700'}`} onClick={() => setBucket('all')}>All ({articles.length})</button>
        {BUCKETS.map((b) => (
          <button key={b} className={`rounded-full px-3 py-1.5 text-xs font-medium ${bucket===b?'bg-stone-900 text-white':'bg-stone-100 text-stone-700'}`} onClick={() => setBucket(b)}>
            {b} ({articles.filter((x) => x.age.bucket === b).length})
          </button>
        ))}
        <label className="ml-2 inline-flex items-center gap-2 text-xs text-stone-600"><input type="checkbox" checked={exOnly} onChange={(e) => setExOnly(e.target.checked)} />Ex-factory overdue</label>
      </div>
      <section className="card overflow-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
            <tr><th className="px-3 py-2">Article</th><th className="px-3 py-2">Buyer/PO</th><th className="px-3 py-2">PP</th><th className="px-3 py-2">Age (days)</th><th className="px-3 py-2">Bucket</th><th className="px-3 py-2">Ex-factory</th><th className="px-3 py-2">Overdue</th></tr>
          </thead>
          <tbody>
            {rows.map(({ a, age }) => (
              <tr key={a.id} className="border-t border-stone-100 align-top">
                <td className="px-3 py-2 font-medium text-stone-900">{a.article ?? a.id}</td>
                <td className="px-3 py-2 text-stone-600">{a.buyer ?? '-'} / {a.po ?? '-'}</td>
                <td className="px-3 py-2 text-stone-600">{a.pp ?? '-'}</td>
                <td className="px-3 py-2 text-stone-700">{age.days ?? '-'}</td>
                <td className="px-3 py-2"><span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] text-stone-700">{age.bucket}</span></td>
                <td className="px-3 py-2 text-stone-600">{a.ex_factory ?? '-'}</td>
                <td className="px-3 py-2">{age.exOverdue ? <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">Overdue</span> : <span className="text-stone-400">-</span>}</td>
              </tr>
            ))}
            {!rows.length && <tr><td className="px-3 py-6 text-sm text-stone-500" colSpan={7}>No rows for this filter.</td></tr>}
          </tbody>
        </table>
      </section>
    </main>
  )
}
