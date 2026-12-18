import { useState, type FormEvent } from 'react'
import { useDeleteRule, useEscalationRules, useUpsertRule } from '../../hooks/useEscalation'
import { useMyPermissions } from '../../hooks/usePermissions'
import type { EscalationRule, UserRole } from '../../lib/types'

const input =
  'mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20'

const ruleLabel: Record<EscalationRule['rule_type'], string> = {
  overdue: 'Overdue',
  no_progress: 'No progress',
  behind_plan: 'Behind plan rate',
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
    <div className="max-w-3xl">
      <h1 className="mb-1 text-xl font-semibold tracking-tight">Escalation rules</h1>
      <p className="mb-6 text-sm text-stone-500">
        Checked hourly on workdays. Each rule notifies at most once per task per day.
      </p>

      {canManage && (
      <form onSubmit={onAdd} className="mb-6 grid gap-3 rounded-lg border border-stone-200 bg-white p-5 shadow-sm sm:grid-cols-2">
        <div>
          <label htmlFor="rule-name" className="block text-sm font-medium text-stone-800">Name</label>
          <input id="rule-name" name="name" required placeholder="Overdue task" className={input} />
        </div>
        <div>
          <label htmlFor="rule-type" className="block text-sm font-medium text-stone-800">Trigger</label>
          <select id="rule-type" name="rule_type" className={input}>
            <option value="overdue">Overdue</option>
            <option value="no_progress">No progress</option>
            <option value="behind_plan">Behind plan rate</option>
          </select>
        </div>
        <div>
          <label htmlFor="rule-delay" className="block text-sm font-medium text-stone-800">Delay (workdays)</label>
          <input id="rule-delay" name="delay_workdays" type="number" min={0} defaultValue={1} className={input} />
        </div>
        <div>
          <label htmlFor="rule-role" className="block text-sm font-medium text-stone-800">Notify role</label>
          <select id="rule-role" name="notify_role" className={input}>
            <option value="management">Management</option>
            <option value="ppc">PPC</option>
          </select>
        </div>
        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input name="notify_creator" type="checkbox" defaultChecked className="h-4 w-4 rounded border-stone-300" />
          Also notify task creator
        </label>
        <div className="flex items-end justify-end">
          <button type="submit" className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-stone-800 active:scale-[0.98]">
            Add rule
          </button>
        </div>
      </form>
      )}

      {isLoading ? (
        <div className="h-24 animate-pulse rounded-lg bg-stone-100" />
      ) : (
        <ul className="divide-y divide-stone-200 rounded-lg border border-stone-200 bg-white">
          {rules?.map((rule) => (
            <li key={rule.id} className="px-4 py-3">
              {editing === rule.id ? (
                <form onSubmit={(e) => onSave(e, rule)} className="grid gap-3 sm:grid-cols-4">
                  <input name="name" defaultValue={rule.name} required className={input} aria-label="Name" />
                  <select name="rule_type" defaultValue={rule.rule_type} className={input} aria-label="Trigger">
                    <option value="overdue">Overdue</option>
                    <option value="no_progress">No progress</option>
                    <option value="behind_plan">Behind plan rate</option>
                  </select>
                  <input name="delay_workdays" type="number" min={0} defaultValue={rule.delay_workdays} className={input} aria-label="Delay" />
                  <select name="notify_role" defaultValue={rule.notify_role} className={input} aria-label="Notify role">
                    <option value="management">Management</option>
                    <option value="ppc">PPC</option>
                  </select>
                  <label className="flex items-center gap-2 text-sm text-stone-700 sm:col-span-2">
                    <input name="notify_creator" type="checkbox" defaultChecked={rule.notify_creator} className="h-4 w-4 rounded border-stone-300" />
                    Notify creator
                  </label>
                  <button type="submit" className="rounded-lg bg-stone-900 px-3 py-2 text-sm text-white">Save</button>
                  <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-stone-300 px-3 py-2 text-sm">Cancel</button>
                </form>
              ) : (
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span className="font-medium text-stone-900">{rule.name}</span>
                  <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600">{ruleLabel[rule.rule_type]}</span>
                  <span className="text-stone-500">after {rule.delay_workdays} workday(s)</span>
                  <span className="text-stone-500">→ {rule.notify_role}{rule.notify_creator ? ' + creator' : ''}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs ${rule.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-100 text-stone-500'}`}>
                    {rule.enabled ? 'enabled' : 'disabled'}
                  </span>
                  <div className="ml-auto flex gap-2">
                    {canManage && (
                      <>
                        <button type="button" onClick={() => upsert.mutate({ ...rule, enabled: !rule.enabled })} className="rounded-lg border border-stone-300 px-3 py-1 text-sm text-stone-700 hover:bg-stone-100">
                          {rule.enabled ? 'Disable' : 'Enable'}
                        </button>
                        <button type="button" onClick={() => setEditing(rule.id)} className="rounded-lg border border-stone-300 px-3 py-1 text-sm text-stone-700 hover:bg-stone-100">Edit</button>
                        <button type="button" onClick={() => remove.mutate(rule.id)} className="rounded-lg border border-red-200 px-3 py-1 text-sm text-red-600 hover:bg-red-50">Delete</button>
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
