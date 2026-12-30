export interface ReminderProfile {
  id: string
  role: string
  department_id: string | null
}

// Department members and any dedicated `ppc` role users are reminded first.
// If the task's department has no approved users yet, fall back to the
// approved PPC department team so open tasks still generate reminders.
export function selectReminderRecipients<T extends ReminderProfile>(
  profiles: T[],
  taskDepartmentId: string | null,
  ppcDepartmentIds: Set<string>,
): T[] {
  const departmentRecipients = profiles.filter(
    (p) => taskDepartmentId !== null && p.department_id === taskDepartmentId,
  )
  const ppcRoleRecipients = profiles.filter((p) => p.role === 'ppc')
  const ppcFallback =
    departmentRecipients.length === 0
      ? profiles.filter((p) => p.department_id !== null && ppcDepartmentIds.has(p.department_id))
      : []

  const seen = new Set<string>()
  return [...ppcRoleRecipients, ...departmentRecipients, ...ppcFallback].filter((p) => {
    if (seen.has(p.id)) return false
    seen.add(p.id)
    return true
  })
}
