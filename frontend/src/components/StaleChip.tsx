type Props = { lastSynced: string | null; hasDocument: boolean; stale: boolean; error?: string | null; now?: number }

export function StaleChip({ lastSynced, hasDocument, stale, error, now = Date.now() }: Props) {
  if (!hasDocument) return <span className="inline-flex rounded-full bg-stone-100 px-2.5 py-1 text-[11px] font-medium text-stone-500">No source</span>
  if (error) return <span className="inline-flex rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700">Error</span>
  if (stale) {
    const mins = lastSynced ? Math.max(1, Math.floor((now - Date.parse(lastSynced)) / 60000)) : null
    return <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-700">Stale{mins ? ` ${mins}m` : ''}</span>
  }
  return <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">Fresh</span>
}
