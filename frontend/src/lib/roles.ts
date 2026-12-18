import type { UserRole } from './types'

export const ROLE_LABELS: Record<UserRole, string> = {
  master_admin: 'Master admin',
  admin: 'Admin',
  ppc: 'PPC manager',
  management: 'Management',
  hod: 'Department head',
  member: 'Member',
}

export const ROLE_BADGES: Record<UserRole, string> = {
  master_admin: 'bg-red-100 text-red-800',
  admin: 'bg-brand-100 text-brand-800',
  ppc: 'bg-violet-100 text-violet-800',
  management: 'bg-sky-100 text-sky-800',
  hod: 'bg-emerald-100 text-emerald-800',
  member: 'bg-stone-100 text-stone-700',
}

// Which roles each role may assign to someone else.
const ASSIGNABLE: Record<UserRole, UserRole[]> = {
  master_admin: ['master_admin', 'admin', 'ppc', 'management', 'hod', 'member'],
  admin: ['ppc', 'management', 'hod', 'member'],
  ppc: ['hod', 'member'],
  management: [],
  hod: ['member'],
  member: ['member'],
}

export function assignableRoles(actor: UserRole): UserRole[] {
  return ASSIGNABLE[actor] ?? []
}

export function canAccessAdmin(role: UserRole): boolean {
  return ['master_admin', 'admin', 'ppc'].includes(role)
}

export function isAdminRole(role: UserRole): boolean {
  return ['master_admin', 'admin'].includes(role)
}

// Short, plain-language access summary per role, shown on the dashboard
// team roster and the login page.
export const ROLE_ACCESS: Record<UserRole, string[]> = {
  master_admin: ['Full control', 'Approve accounts', 'Assign any role', 'Admin dashboard', 'Create & edit tasks'],
  admin: ['Approve accounts', 'Assign roles', 'Admin dashboard', 'Create & edit tasks'],
  ppc: ['Assign HOD / member', 'Admin dashboard', 'Create & edit tasks'],
  management: ['View every department', 'Oversight only'],
  hod: ['Lead one department', 'Report progress'],
  member: ['Work on assigned tasks', 'Report progress'],
}

export function roleAccess(role: UserRole): string[] {
  return ROLE_ACCESS[role] ?? []
}

// Order used when listing people, most privileged first.
export const ROLE_ORDER: UserRole[] = ['master_admin', 'admin', 'ppc', 'management', 'hod', 'member']

// Roles that can see the whole company roster; everyone else sees their department.
export function canSeeAllDepartments(role: UserRole): boolean {
  return ['master_admin', 'admin', 'ppc'].includes(role)
}
