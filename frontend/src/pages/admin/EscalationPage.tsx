import { useState, type FormEvent } from 'react'
import { useDeleteRule, useEscalationRules, useUpsertRule } from '../../hooks/useEscalation'
import { useMyPermissions } from '../../hooks/usePermissions'
import type { EscalationRule, UserRole } from '../../lib/types'
import { Icon } from '../../components/icons'
import { Badge, EmptyState, PageHeader } from '../../components/ui'

const ruleLabel: Record<EscalationRule['rule_type'], string> = {
  overdue: 'Overdue',
  no_progress: 'No progress',
  behind_plan: 'Behind plan rate',
}

const TRIGGER_HINT: Record<EscalationRule['rule_type'], string> = {
  overdue: 'Fires when the planned end date passes with work remaining.',
  no_progress: 'Fires when no units are reported for the delay window.',
  behind_plan: 'Fires when output runs behind the required daily rate.',
}

export function EscalationPage() {
  const { data: rules, isLoading } = useEscalationRules()
  const { has } = useMyPermissions()
  const canManage = has('escalation.manage')
  const upsert = useUpsertRule()
  const remove = useDeleteRule()
  const [editing, setEditing] = useState<string | null>(null)

  async function onAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const fd = new FormData(form)
    await upsert.mutateAsync({
      name: String(fd.get('name')),
      rule_type: String(fd.get('rule_type')) as EscalationRule['rule_type'],
      delay_workdays: Number(fd.get('delay_workdays')),
      notify_role: String(fd.get('notify_role')) as UserRole,
      notify_creator: fd.get('notify_creator') === 'on',
      enabled: true,
    })
    form.reset()
  }

  async function onSave(e: FormEvent<HTMLFormElement>, rule: EscalationRule) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    await upsert.mutateAsync({
      id: rule.id,
      name: String(fd.get('name')),
      rule_type: String(fd.get('rule_type')) as EscalationRule['rule_type'],
      delay_workdays: Number(fd.get('delay_workdays')),
      notify_role: String(fd.get('notify_role')) as UserRole,
      notify_creator: fd.get('notify_creator') === 'on',
      enabled: rule.enabled,
    })
    setEditing(null)
  }

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        icon="alert"
        eyebrow="Automation"
        title="Escalation rules"
        description="Checked hourly on workdays. Each rule notifies at most once per task per day."
      />

      {canManage && (
        <form onSubmit={onAdd} className="card animate-rise mb-6 p-4">
          <div className="mb-3 flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-100 text-brand-700">
              <Icon name="plus" size={14} />
            </span>
            <h2 className="text-sm font-semibold text-stone-900">New rule</h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="rule-name" className="label">Name</label>
              <input id="rule-name" name="name" required placeholder="Overdue task" className="field mt-1" />
            </div>
            <div>
              <label htmlFor="rule-type" className="label">Trigger</label>
              <select id="rule-type" name="rule_type" className="field mt-1">
                <option value="overdue">Overdue</option>
                <option value="no_progress">No progress</option>
                <option value="behind_plan">Behind plan rate</option>
              </select>
            </div>
            <div>
              <label htmlFor="rule-delay" className="label">Delay (workdays)</label>
              <input id="rule-delay" name="delay_workdays" type="number" min={0} defaultValue={1} className="field mt-1" />
            </div>
            <div>
              <label htmlFor="rule-role" className="label">Notify role</label>
              <select id="rule-role" name="notify_role" className="field mt-1">
                <option value="management">Management</option>
                <option value="ppc">PPC</option>
              </select>
            </div>
            <label className="flex items-center gap-2 self-end pb-2 text-sm text-stone-700">
              <input name="notify_creator" type="checkbox" defaultChecked className="h-4 w-4 rounded border-stone-300" />
              Also notify task creator
            </label>
            <div className="flex items-end justify-end">
              <button type="submit" className="btn btn-primary">
                <Icon name="plus" size={14} /> Add rule
              </button>
            </div>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="skeleton h-24 rounded-2xl" />
      ) : (rules ?? []).length === 0 ? (
        <EmptyState
          icon="alert"
          title="No escalation rules yet"
          description="Add a rule above to notify a role when tasks slip past the plan."
        />
      ) : (
        <ul className="card animate-rise delay-1 divide-y divide-stone-100 overflow-hidden">
          {rules?.map((rule) => (
            <li key={rule.id} className="px-4 py-3 transition hover:bg-stone-50/70">
              {editing === rule.id ? (
                <form onSubmit={(e) => onSave(e, rule)} className="animate-pop grid gap-3 sm:grid-cols-4">
                  <input name="name" defaultValue={rule.name} required className="field" aria-label="Name" />
                  <select name="rule_type" defaultValue={rule.rule_type} className="field" aria-label="Trigger">
                    <option value="overdue">Overdue</option>
                    <option value="no_progress">No progress</option>
                    <option value="behind_plan">Behind plan rate</option>
                  </select>
                  <input name="delay_workdays" type="number" min={0} defaultValue={rule.delay_workdays} className="field" aria-label="Delay" />
                  <select name="notify_role" defaultValue={rule.notify_role} className="field" aria-label="Notify role">
                    <option value="management">Management</option>
                    <option value="ppc">PPC</option>
                  </select>
                  <label className="flex items-center gap-2 text-sm text-stone-700 sm:col-span-2">
                    <input name="notify_creator" type="checkbox" defaultChecked={rule.notify_creator} className="h-4 w-4 rounded border-stone-300" />
                    Notify creator
                  </label>
                  <button type="submit" className="btn btn-primary btn-sm">Save</button>
                  <button type="button" onClick={() => setEditing(null)} className="btn btn-ghost btn-sm">Cancel</button>
                </form>
              ) : (
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-stone-100 text-stone-600">
                    <Icon name="flame" size={15} />
                  </span>
                  <div className="min-w-0">
                    <span className="block font-medium text-stone-900">{rule.name}</span>
                    <span className="block text-[11px] text-stone-500">{TRIGGER_HINT[rule.rule_type]}</span>
                  </div>
                  <Badge tone="neutral">{ruleLabel[rule.rule_type]}</Badge>
                  <span className="text-stone-500">after {rule.delay_workdays} workday(s)</span>
                  <span className="text-stone-500">→ {rule.notify_role}{rule.notify_creator ? ' + creator' : ''}</span>
                  <Badge tone={rule.enabled ? 'emerald' : 'neutral'} dot>
                    {rule.enabled ? 'enabled' : 'disabled'}
                  </Badge>
                  <div className="ml-auto flex gap-1.5">
                    {canManage && (
                      <>
                        <button type="button" onClick={() => upsert.mutate({ ...rule, enabled: !rule.enabled })} className="btn btn-ghost btn-sm">
                          {rule.enabled ? 'Disable' : 'Enable'}
                        </button>
                        <button type="button" onClick={() => setEditing(rule.id)} className="btn btn-ghost btn-sm">
                          <Icon name="settings" size={13} /> Edit
                        </button>
                        <button type="button" onClick={() => remove.mutate(rule.id)} className="btn btn-danger btn-sm">
                          <Icon name="x" size={13} /> Delete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
