import type { TaskWithDepartment } from '../lib/types'
import { ppcAssetUrl } from '../lib/ppcVisual'
import { Icon } from './icons'

export type WorkflowScope = 'unstarted' | 'active' | 'done' | 'revoked'

interface Step {
  scope: WorkflowScope
  label: string
  hint: string
  art: string
  count: number
  tone: 'brand' | 'sky' | 'emerald' | 'rose'
}

interface Props {
  tasks: TaskWithDepartment[]
  /** The tab currently shown in the task list, if any. */
  active: WorkflowScope | null
  onPick: (scope: WorkflowScope) => void
  isLoading?: boolean
}

const TONE = {
  brand: { bar: 'bg-brand-500', ring: 'ring-brand-300', text: 'text-brand-700', icon: 'bg-brand-100 text-brand-800' },
  sky: { bar: 'bg-sky-500', ring: 'ring-sky-300', text: 'text-sky-700', icon: 'bg-sky-100 text-sky-700' },
  emerald: { bar: 'bg-emerald-500', ring: 'ring-emerald-300', text: 'text-emerald-700', icon: 'bg-emerald-100 text-emerald-700' },
  rose: { bar: 'bg-rose-500', ring: 'ring-rose-300', text: 'text-rose-700', icon: 'bg-rose-100 text-rose-700' },
}

/** Assigned → In production → Completed. Clicking a stage filters the task list. */
export function TaskWorkflow({ tasks, active, onPick, isLoading = false }: Props) {
  const open = tasks.filter((t) => t.status === 'pending' || t.status === 'in_progress')
  const steps: Step[] = [
    {
      scope: 'unstarted',
      label: 'Assigned',
      hint: 'Not started yet',
      art: ppcAssetUrl('assigned'),
      count: open.filter((t) => t.done === 0).length,
      tone: 'brand',
    },
    {
      scope: 'active',
      label: 'In production',
      hint: 'Progress reported',
      art: ppcAssetUrl('in-progress'),
      count: open.filter((t) => t.done > 0).length,
      tone: 'sky',
    },
    {
      scope: 'done',
      label: 'Completed',
      hint: 'Target reached',
      art: ppcAssetUrl('completed'),
      count: tasks.filter((t) => t.status === 'completed').length,
      tone: 'emerald',
    },
    {
      scope: 'revoked',
      label: 'Revoked',
      hint: 'Assignments taken back',
      art: ppcAssetUrl('all-clear'),
      count: tasks.filter((t) => t.revoked_at).length,
      tone: 'rose',
    },
  ]
  const total = tasks.length

  if (isLoading) {
    return <div className="skeleton h-[7.5rem] rounded-2xl" />
  }

  return (
    <section aria-label="Task workflow">
      <div className="grid gap-2 sm:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] sm:items-stretch">
        {steps.map((step, i) => {
          const tone = TONE[step.tone]
          const selected = active === step.scope
          const share = total > 0 ? Math.round((step.count / total) * 100) : 0
          return (
            <div key={step.scope} className="contents">
              {i > 0 && (
                <span className="hidden items-center justify-center text-stone-300 sm:flex" aria-hidden="true">
                  <Icon name="chevronRight" size={16} />
                </span>
              )}
              <button
                type="button"
                onClick={() => onPick(step.scope)}
                aria-pressed={selected}
                className={`card card-lift animate-rise relative flex items-center gap-3 overflow-hidden p-3 text-left transition ${
                  selected ? `ring-2 ${tone.ring}` : ''
                }`}
              >
                <span className="grid h-14 w-[4.5rem] shrink-0 place-items-center rounded-xl bg-stone-50 ring-1 ring-stone-100">
                  <img src={step.art} alt="" width={64} height={48} className="h-12 w-auto" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-1.5">
                    <span className="text-2xl font-semibold tabular-nums leading-none tracking-tight text-stone-900">
                      {step.count}
                    </span>
                    <span className="text-[11px] tabular-nums text-stone-400">{share}%</span>
                  </span>
                  <span className="mt-1 block truncate text-sm font-medium text-stone-900">{step.label}</span>
                  <span className="block truncate text-[11px] text-stone-500">{step.hint}</span>
                  <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-stone-100">
                    <span
                      className={`block h-full rounded-full transition-[width] duration-700 ease-out ${tone.bar}`}
                      style={{ width: `${share}%` }}
                    />
                  </span>
                </span>
              </button>
            </div>
          )
        })}
      </div>
    </section>
  )
}
