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
  hod: [],
  member: [],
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
