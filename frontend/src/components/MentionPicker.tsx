import { useMemo, useState } from 'react'
import { useAddMention, useMentionCandidates, useTaskMentions } from '../hooks/useMentions'
import { initialsOf, ROLE_LABELS } from '../lib/roles'
import { Avatar, EmptyState } from './ui'
import { Icon } from './icons'

export function MentionPicker({ taskId }: { taskId: string }) {
  const { data: candidates, isLoading } = useMentionCandidates()
  const { data: mentions } = useTaskMentions(taskId)
  const add = useAddMention(taskId)
  const [selected, setSelected] = useState('')
  const [query, setQuery] = useState('')
  const mentionedIds = new Set((mentions ?? []).map((m) => m.mentioned_user_id))
  const available = (candidates ?? []).filter((c) => !mentionedIds.has(c.id))

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return available
    return available.filter(
      (c) => (c.full_name ?? '').toLowerCase().includes(q) || c.email.toLowerCase().includes(q),
    )
  }, [available, query])

  return (
    <div className="space-y-2">
      <div className="card overflow-hidden">
        <div className="flex items-center gap-2 border-b border-stone-100 bg-stone-50/60 px-3.5 py-2">
          <Icon name="users" size={14} className="text-sky-600" />
          <h3 className="text-sm font-semibold text-stone-900">Tag management</h3>
          {!!mentions?.length && (
            <span className="ml-auto rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800">
              {mentions.length}
            </span>
          )}
        </div>

        <div className="space-y-2.5 p-3.5">
          <div className="flex flex-wrap gap-1.5">
            {mentions?.map((m) => (
              <span key={m.id} className="chip bg-sky-100 text-sky-800">
                <Icon name="bell" size={11} />@{m.profiles?.full_name ?? m.profiles?.email ?? 'user'}
              </span>
            ))}
            {mentions?.length === 0 && <span className="text-xs text-stone-500">Nobody tagged yet.</span>}
          </div>

          {available.length > 0 && (
            <>
              <div className="relative">
                <Icon
                  name="search"
                  size={14}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400"
                />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search people…"
                  className="field py-1.5 pl-8 text-xs"
                  aria-label="Person to mention"
                />
              </div>

              <ul className="scroll-thin max-h-44 space-y-0.5 overflow-y-auto" role="listbox" aria-label="People to tag">
                {visible.map((c) => {
                  const active = selected === c.id
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => setSelected(c.id)}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition ${
                          active ? 'bg-sky-50 ring-1 ring-sky-200' : 'hover:bg-stone-50'
                        }`}
                      >
                        <Avatar initials={initialsOf(c.full_name, c.email)} seed={c.id} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-medium text-stone-900">
                            {c.full_name ?? c.email}
                          </span>
                          <span className="block truncate text-[11px] text-stone-500">{ROLE_LABELS[c.role]}</span>
                        </span>
                        {active && <Icon name="check" size={13} className="shrink-0 text-sky-600" />}
                      </button>
                    </li>
                  )
                })}
                {visible.length === 0 && (
                  <li className="px-2 py-4 text-center text-xs text-stone-500">No one matches that search.</li>
                )}
              </ul>

              <button
                type="button"
                disabled={!selected || add.isPending}
                onClick={() => {
                  add.mutate(selected, { onSuccess: () => setSelected('') })
                }}
                className="btn btn-ghost btn-sm w-full"
              >
                <Icon name="plus" size={13} /> Mention
              </button>
            </>
          )}
        </div>
      </div>

      {!isLoading && candidates && available.length === 0 && (
        <EmptyState
          icon="users"
          title="No one left to tag"
          description="Everyone who can be tagged is already on this task."
        />
      )}
    </div>
  )
}
