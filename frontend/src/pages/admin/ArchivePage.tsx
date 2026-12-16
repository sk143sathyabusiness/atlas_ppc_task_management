import { Link } from 'react-router-dom'
import { useArchivedTasks } from '../../hooks/useActivity'
import type { TaskWithDepartment } from '../../lib/types'

export function ArchivePage() {
  const { data: archived, isLoading } = useArchivedTasks()

  return (
    <div className="max-w-5xl">
      <h1 className="mb-1 text-xl font-semibold tracking-tight">Archive</h1>
      <p className="mb-6 text-sm text-stone-500">Completed and cancelled tasks.</p>

      {isLoading ? (
        <div className="h-24 animate-pulse rounded-lg bg-stone-100" />
      ) : (archived ?? []).length === 0 ? (
        <div className="rounded-lg border border-dashed border-stone-300 bg-white px-6 py-16 text-center text-sm text-stone-500">
          Nothing archived yet.
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-stone-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-stone-200 bg-stone-50 text-xs uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-4 py-3 font-medium">Task</th>
                <th className="px-4 py-3 font-medium">Department</th>
                <th className="px-4 py-3 font-medium">Final</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {(archived as unknown as TaskWithDepartment[]).map((t) => (
                <tr key={t.id} className="transition hover:bg-stone-50">
                  <td className="px-4 py-3">
                    <Link to={`/tasks/${t.id}`} className="font-medium text-stone-900 hover:underline">{t.title}</Link>
                  </td>
                  <td className="px-4 py-3 text-stone-700">{t.departments?.name ?? '—'}</td>
                  <td className="px-4 py-3 tabular-nums text-stone-700">{t.done}/{t.quantity}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${t.status === 'completed' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'}`}>
                      {t.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-stone-500">
                    {new Date(t.updated_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
