import { Link } from 'react-router-dom'
import { useArchivedTasks } from '../../hooks/useActivity'
import type { TaskWithDepartment } from '../../lib/types'
import { Icon } from '../../components/icons'
import { Badge, EmptyState, PageHeader, ProgressBar } from '../../components/ui'

export function ArchivePage() {
  const { data: archived, isLoading } = useArchivedTasks()
  const rows = (archived as unknown as TaskWithDepartment[] | undefined) ?? []
  const completed = rows.filter((t) => t.status === 'completed').length
  const cancelled = rows.filter((t) => t.status === 'cancelled').length

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        icon="archive"
        eyebrow="History"
        title="Archive"
        description="Completed and cancelled tasks, most recently updated first."
        actions={
          <div className="flex gap-2 text-xs">
            <span className="chip bg-emerald-100 text-emerald-800">{completed} completed</span>
            <span className="chip bg-rose-100 text-rose-700">{cancelled} cancelled</span>
          </div>
        }
      />

      {isLoading ? (
        <div className="skeleton h-48 rounded-2xl" />
      ) : rows.length === 0 ? (
        <EmptyState icon="archive" title="Nothing archived yet" description="Tasks appear here once they are completed or cancelled." />
      ) : (
        <div className="card overflow-hidden">
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead>
                <tr className="border-b border-stone-100 bg-stone-50/70">
                  {['Task', 'Department', 'Final', 'Status', 'Updated'].map((h) => (
                    <th key={h} className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-stone-400">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {rows.map((t) => (
                  <tr key={t.id} className="transition hover:bg-stone-50/70">
                    <td className="px-4 py-3">
                      <Link to={`/tasks/${t.id}`} className="font-medium text-stone-900 hover:underline">{t.title}</Link>
                      {t.style_ref && <div className="font-mono text-[11px] text-stone-400">{t.style_ref}</div>}
                      {t.revoked_at && (
                        <div className="text-[11px] text-rose-600">
                          Revoked{t.revoke_reason ? ` · ${t.revoke_reason}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-stone-700">{t.departments?.name ?? '—'}</td>
                    <td className="px-4 py-3">
                      <div className="w-28">
                        <div className="mb-1 text-[11px] tabular-nums text-stone-500">
                          {t.done.toLocaleString('en-IN')}/{t.quantity.toLocaleString('en-IN')}
                        </div>
                        <ProgressBar value={t.quantity ? (t.done / t.quantity) * 100 : 0} tone={t.status === 'completed' ? 'emerald' : 'stone'} size="sm" />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={t.status === 'completed' ? 'emerald' : 'rose'} dot>{t.status}</Badge>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-stone-500">
                      {new Date(t.updated_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-stone-400">
        <Icon name="archive" size={12} /> Showing the most recent 200 archived tasks.
      </p>
    </div>
  )
}
