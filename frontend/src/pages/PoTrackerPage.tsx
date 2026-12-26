import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { LiveBanner } from '../components/LiveBanner'
import { PoTrackerBoard } from '../components/PoTrackerBoard'
import { PageHeader } from '../components/ui'
import { Icon } from '../components/icons'
import { useLiveUpdate } from '../hooks/useLiveUpdate'
import { useTaskDesk } from '../hooks/useTaskDesk'
import { TRACKER_CSV_HEADERS, articleEtas, poEtas, trackerCsvRows, type TrackerFocus } from '../production/tracker'

const FOCI: TrackerFocus[] = ['all', 'wh', 'cutting', 'stitching', 'packing', 'ex']

function csvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

export function PoTrackerPage() {
  const live = useLiveUpdate()
  const desk = useTaskDesk()
  const articles = live.data?.articles ?? []
  const etas = useMemo(() => ({
    byPo: poEtas(articles, desk.tasks),
    byArticle: articleEtas(desk.tasks),
  }), [articles, desk.tasks])
  const [params] = useSearchParams()
  const focusParam = params.get('focus') as TrackerFocus | null
  const focus: TrackerFocus = focusParam && FOCI.includes(focusParam) ? focusParam : 'all'
  const po = params.get('po')

  const csv = useMemo(() => {
    const rows = trackerCsvRows(articles).map((r) => r.map(csvCell).join(','))
    return [TRACKER_CSV_HEADERS.join(','), ...rows].join('\n')
  }, [articles])

  function exportCsv() {
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `po-tracker-${new Date().toISOString().slice(0, 10)}.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  return <div className="animate-fade-in mx-auto max-w-7xl space-y-4">
    <PageHeader
      icon="target"
      eyebrow="PPC"
      title="PO tracker"
      description="See each PO against its ex-factory date: WH qty and fabric, cutting and stitching against trims, packing against PO qty and target. Alerts keep a history in Excel on Drive."
      actions={<>
        <Link className="btn btn-ghost min-h-11" to="/reports">View report</Link>
        <button className="btn btn-primary min-h-11 gap-2" onClick={exportCsv} disabled={!articles.length}>
          <Icon name="archive" size={15} /> Export CSV
        </button>
      </>}
    />
    <LiveBanner state={live.state} staleUpstream={live.staleUpstream} retryCount={live.retryCount} paused={live.paused}
      onRefresh={() => { void live.manualRefresh() }} intervalMs={live.intervalMs} onIntervalChange={live.setIntervalMs} />
    {live.error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{live.error}</p>}
    {!live.data && !live.error && <p className="rounded-xl border border-dashed border-stone-200 bg-stone-50 px-4 py-6 text-center text-sm text-stone-600">Loading the engine data...</p>}
    {live.data && <div className="card p-4">
      <PoTrackerBoard articles={articles} initialFocus={focus} initialPo={po} etas={etas} />
    </div>}
  </div>
}
