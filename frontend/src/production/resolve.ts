export type Staff = { id: string; name: string; department: string; factory: string; location: string; is_hod?: boolean; active?: boolean }
export type Resolution = { assignee: Staff | null; path: 'employee' | 'hod_fallback' | 'unresolved' }

function norm(v: string) { return v.trim().toLowerCase() }

export function resolveAssignee(staff: Staff[], department: string, factory: string, location: string): Resolution {
  const dep = norm(department), fac = norm(factory), loc = norm(location)
  const active = staff.filter((s) => s.active !== false && norm(s.department) === dep)
  const employees = active.filter((s) => !s.is_hod && norm(s.factory) === fac && norm(s.location) === loc)
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  if (employees[0]) return { assignee: employees[0], path: 'employee' }
  const hods = active.filter((s) => !!s.is_hod).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  if (hods[0]) return { assignee: hods[0], path: 'hod_fallback' }
  return { assignee: null, path: 'unresolved' }
}
