import { useActivity } from '../../hooks/useActivity'
import { PpcFeedback } from '../../components/PpcFeedback'

export function ActivityPage() {
  const { data: activity, isLoading } = useActivity()

  return (
    <div className="max-w-3xl">
      <h1 className="mb-1 text-xl font-semibold tracking-tight">Activity</h1>
      <p className="mb-6 text-sm text-stone-500">Latest progress reports across all departments.</p>

      {isLoading ? (
        <PpcFeedback state="loading" compact />
      ) : (activity ?? []).length === 0 ? (
        <PpcFeedback state="empty" compact />
      ) : (
        <ol className="relative ml-3 space-y-4 border-l border-stone-200 pl-6">
          {activity!.map((a, i) => (
            <li key={a.id} className={`animate-rise${i < 3 ? ` animate-rise-${i}` : ''} relative`}>
              <span className="absolute -left-[30px] top-1.5 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-4 ring-white" />
              <p className="text-sm text-stone-900">
                <span className="font-medium">{a.profiles?.full_name ?? a.profiles?.email ?? 'Someone'}</span>{' '}
                reported <span className="font-semibold text-emerald-700">+{a.delta_units}</span> on{' '}
                <span className="font-medium">{a.tasks?.title ?? 'a deleted task'}</span>
              </p>
              {a.note && <p className="mt-0.5 text-sm text-stone-500">“{a.note}”</p>}
              <p className="mt-0.5 text-xs tabular-nums text-stone-400">
                {new Date(a.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
              </p>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
