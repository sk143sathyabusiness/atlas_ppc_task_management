import { useState } from 'react'
import { useAddMention, useMentionCandidates, useTaskMentions } from '../hooks/useMentions'

export function MentionPicker({ taskId }: { taskId: string }) {
  const { data: candidates } = useMentionCandidates()
  const { data: mentions } = useTaskMentions(taskId)
  const add = useAddMention(taskId)
  const [selected, setSelected] = useState('')
  const mentionedIds = new Set((mentions ?? []).map((m) => m.mentioned_user_id))
  const available = (candidates ?? []).filter((c) => !mentionedIds.has(c.id))

  return (
    <div className="rounded-lg border border-stone-200 bg-white p-4">
      <p className="text-sm font-medium text-stone-800">Tag management</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {mentions?.map((m) => (
          <span key={m.id} className="inline-flex items-center rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-medium text-sky-800">
            @{m.profiles?.full_name ?? m.profiles?.email ?? 'user'}
          </span>
        ))}
        {mentions?.length === 0 && <span className="text-xs text-stone-500">Nobody tagged yet.</span>}
      </div>
      <div className="mt-3 flex gap-2">
        <select
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          className="min-w-48 rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-800"
          aria-label="Person to mention"
        >
          <option value="">Select a person…</option>
          {available.map((c) => (
            <option key={c.id} value={c.id}>{c.full_name ?? c.email}</option>
          ))}
        </select>
        <button
          type="button"
          disabled={!selected || add.isPending}
          onClick={() => {
            add.mutate(selected, { onSuccess: () => setSelected('') })
          }}
          className="rounded-lg border border-stone-300 px-3 py-2 text-sm text-stone-700 transition hover:bg-stone-100 disabled:opacity-50"
        >
          Mention
        </button>
      </div>
    </div>
  )
}
