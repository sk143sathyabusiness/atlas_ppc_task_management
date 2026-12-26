import { Link } from 'react-router-dom'
import type { TaskDesk } from '../hooks/useTaskDesk'
import { LiveBanner } from './LiveBanner'
import { TaskPanel } from './TaskPanel'
import { Icon } from './icons'

export function DeskTools({ desk }: { desk: TaskDesk }) {
  const { live, query } = desk
  const reason = query.error?.message
  return <>
    <LiveBanner state={live.state} staleUpstream={live.staleUpstream} retryCount={live.retryCount} paused={live.paused}
      onRefresh={() => { void live.manualRefresh(); void query.refetch() }} intervalMs={live.intervalMs} onIntervalChange={live.setIntervalMs} />
    {live.error && <p role="alert" className="text-sm text-rose-800">Articles: {live.error}</p>}
    {live.data && !desk.articles.length && !live.error && <p className="text-sm text-stone-700">No running articles. <Link className="font-semibold underline" to="/import-plan">Open Import plan</Link></p>}
    {query.isError && <div role="alert" className="flex items-center justify-between gap-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-900">
      <span>Tasks unavailable. {reason?.includes('eta') ? 'Apply the ETA migration in Supabase, then retry.' : reason}</span>
      <button className="btn btn-ghost" onClick={() => void query.refetch()}>Retry</button>
    </div>}
    {desk.message && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-900">{desk.message}</p>}
    {desk.manager && desk.panel && <TaskPanel desk={desk} />}
  </>
}

export function DeskSearch({ value, change, label }: { value: string; change: (v:string) => void; label:string }) {
  return <label className="relative block min-w-0 flex-1">
    <Icon name="search" size={17} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-stone-500" />
    <input type="search" className="field min-h-11 pl-10" placeholder={label} aria-label={label} value={value} onChange={e => change(e.target.value)} />
  </label>
}

export const pageSize = 25
export function DeskPager({ count, page, change }: { count:number; page:number; change:(page:number) => void }) {
  if (count <= pageSize) return null
  return <div className="flex items-center justify-between gap-2 border-t border-stone-200 p-4 text-xs tabular-nums text-stone-600">
    <span>{page * pageSize + 1}–{Math.min(count, (page+1)*pageSize)} of {count}</span>
    <div className="flex gap-2">
      <button className="btn btn-ghost size-11" aria-label="Previous page" disabled={!page} onClick={() => change(page-1)}><Icon name="chevronLeft" size={16}/></button>
      <button className="btn btn-ghost size-11" aria-label="Next page" disabled={(page+1)*pageSize >= count} onClick={() => change(page+1)}><Icon name="chevronRight" size={16}/></button>
    </div>
  </div>
}
