import { useActivity } from '../../hooks/useActivity'
import { PpcFeedback } from '../../components/PpcFeedback'
import { Icon } from '../../components/icons'
import { Avatar, PageHeader } from '../../components/ui'
import { initialsOf } from '../../lib/roles'

export function ActivityPage() {
  const { data: activity, isLoading } = useActivity()

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        icon="activity"
        eyebrow="History"
        title="Activity"
        description="Latest progress reports across all departments."
        actions={
          (activity ?? []).length > 0 ? (
            <span className="chip bg-emerald-100 text-emerald-800">
              <Icon name="activity" size={12} /> {(activity ?? []).length} reports
            </span>
          ) : undefined
        }
      />

      {isLoading ? (
        <PpcFeedback state="loading" compact />
      ) : (activity ?? []).length === 0 ? (
        <PpcFeedback state="empty" compact />
      ) : (
        <div className="relative">
          <span
            aria-hidden="true"
            className="absolute bottom-4 left-[19px] top-4 w-px bg-gradient-to-b from-stone-200 via-stone-200 to-transparent"
          />
          <ol className="relative space-y-3">
            {activity!.map((a, i) => {
              const name = a.profiles?.full_name ?? a.profiles?.email ?? 'Someone'
              return (
                <li key={a.id} className={`animate-rise relative flex gap-3${i < 6 ? ` delay-${i + 1}` : ''}`}>
                  <span className="relative z-10 mt-2 shrink-0 rounded-full bg-paper p-1">
                    <Avatar initials={initialsOf(a.profiles?.full_name, a.profiles?.email)} seed={a.profiles?.email ?? a.id} size="sm" />
                  </span>
                  <div className="card card-lift min-w-0 flex-1 p-3.5">
                    <p className="text-sm leading-relaxed text-stone-900">
                      <span className="font-medium">{name}</span>{' '}
                      reported <span className="font-semibold text-emerald-700">+{a.delta_units}</span> on{' '}
                      <span className="font-medium">{a.tasks?.title ?? 'a deleted task'}</span>
                    </p>
                    {a.note && (
                      <p className="mt-1 rounded-lg bg-stone-50 px-3 py-2 text-sm italic leading-relaxed text-stone-600">
                        “{a.note}”
                      </p>
                    )}
                    <p className="mt-1.5 flex items-center gap-1 text-xs tabular-nums text-stone-400">
                      <Icon name="clock" size={12} /> {new Date(a.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                    </p>
                  </div>
                </li>
              )
            })}
          </ol>
        </div>
      )}
    </div>
  )
}
