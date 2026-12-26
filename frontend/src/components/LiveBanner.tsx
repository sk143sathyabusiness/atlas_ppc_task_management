type Props = {
  state: 'live' | 'reconnecting'
  staleUpstream: boolean
  retryCount: number
  paused: boolean
  onRefresh: () => void
  intervalMs: number
  onIntervalChange: (ms: number) => void
}

const OPTIONS = [
  { label: '15s', ms: 15000 },
  { label: '60s', ms: 60000 },
  { label: '5m', ms: 300000 },
]

export function LiveBanner({ state, staleUpstream, retryCount, paused, onRefresh, intervalMs, onIntervalChange }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3 text-sm">
      <span className={`inline-flex items-center gap-2 font-medium ${state === 'reconnecting' ? 'text-amber-700' : 'text-emerald-700'}`}>
        <span className={`inline-block h-2 w-2 rounded-full ${state === 'reconnecting' ? 'bg-amber-500' : 'bg-emerald-500'}`} />
        {state === 'reconnecting' ? `Reconnecting (attempt ${retryCount})` : paused ? 'Paused (tab hidden)' : 'Live'}
      </span>
      {staleUpstream ? <span className="text-amber-800">Source changed upstream. Refresh to apply.</span> : null}
      <div className="ml-auto flex items-center gap-2">
        <label className="text-xs text-stone-500">Poll
          <select className="ml-2 rounded-md border border-stone-300 bg-white px-2 py-1 text-xs text-stone-800" value={intervalMs} onChange={(e) => onIntervalChange(Number(e.target.value))}>
            {OPTIONS.map((o) => <option key={o.ms} value={o.ms}>{o.label}</option>)}
          </select>
        </label>
        <button type="button" className="rounded-md border border-stone-300 px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-50" onClick={onRefresh}>Refresh now</button>
      </div>
    </div>
  )
}
