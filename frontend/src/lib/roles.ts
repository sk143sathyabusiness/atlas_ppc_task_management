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
  admin: ['Approve accounts', 'Assign roles', 'Revoke assigned tasks', 'Admin dashboard', 'Create & edit tasks'],
  ppc: ['Assign HOD / member', 'Admin dashboard', 'Create & edit tasks'],
  management: ['View every department', 'Revoke assigned tasks', 'Oversight'],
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

/* ----------------------------------------------------------------
   Role identity: one-line purpose, the daily job, and the things
   this role is accountable for. Used by the role card, the access
   page and the sign-in screen so the product explains itself.
----------------------------------------------------------------- */

export interface RoleProfile {
  tagline: string
  purpose: string
  /** What this role actually does day to day, in priority order. */
  duties: { title: string; detail: string }[]
  /** Where this role should start when they sign in. */
  startHere: { label: string; to: string }[]
  /** Tailwind classes for the accent surface. */
  accent: string
  chip: string
}

export const ROLE_PROFILES: Record<UserRole, RoleProfile> = {
  master_admin: {
    tagline: 'Owns the system end to end',
    purpose:
      'The final authority on accounts, roles and access. Every capability in Atlas is available to you, and only you can hand out the most sensitive rights.',
    duties: [
      { title: 'Approve and provision accounts', detail: 'Add people, approve sign-ups and settle any access dispute.' },
      { title: 'Set the role structure', detail: 'Assign any role, including other admins, and adjust individual rights.' },
      { title: 'Watch the whole floor', detail: 'Overview, logs and audit trail are always yours to inspect.' },
      { title: 'Keep the system honest', detail: 'Own escalation rules, calendars and the message pipeline.' },
    ],
    startHere: [
      { label: 'Admin overview', to: '/admin' },
      { label: 'Manage rights', to: '/admin/rights' },
      { label: 'Approve people', to: '/admin/users' },
    ],
    accent: 'from-rose-500 via-red-600 to-red-800',
    chip: 'bg-red-100 text-red-800',
  },
  admin: {
    tagline: 'Runs accounts, roles and approvals',
    purpose:
      'You keep the organisation staffed and correctly permissioned. You approve new accounts, set roles, and can open the Admin area for day-to-day operations.',
    duties: [
      { title: 'Approve new accounts', detail: 'Review pending sign-ups, assign a role and a department, then approve.' },
      { title: 'Keep roles accurate', detail: 'Move people between roles as responsibilities change.' },
      { title: 'Support the planning team', detail: 'Step in on departments, calendars and escalation when needed.' },
      { title: 'Audit what happened', detail: 'Use logs and activity to answer “who changed what, when”.' },
    ],
    startHere: [
      { label: 'Waiting for approval', to: '/admin/users' },
      { label: 'People directory', to: '/people' },
      { label: 'Activity feed', to: '/admin/activity' },
    ],
    accent: 'from-brand-500 via-brand-600 to-brand-800',
    chip: 'bg-brand-100 text-brand-800',
  },
  ppc: {
    tagline: 'Plans the work and assigns it',
    purpose:
      'You turn orders into production tasks, assign them to departments, and keep the plan realistic. Your People page is where you add and organise the team.',
    duties: [
      { title: 'Create and schedule tasks', detail: 'Set quantity, priority, department and planned dates.' },
      { title: 'Add and organise people', detail: 'Add members and HODs, and move people between departments.' },
      { title: 'Watch capacity', detail: 'Use Insights to catch overloaded departments before they slip.' },
      { title: 'Keep the plan current', detail: 'Adjust dates and quantities as reality changes on the floor.' },
    ],
    startHere: [
      { label: 'Create a task', to: '/' },
      { label: 'Add a person', to: '/people/add' },
      { label: 'Department workload', to: '/insights' },
    ],
    accent: 'from-violet-500 via-violet-600 to-purple-800',
    chip: 'bg-violet-100 text-violet-800',
  },
  management: {
    tagline: 'Oversight across every department',
    purpose:
      'You read the operation, you do not run it. Insights and the dashboard give you an honest picture of what is on track, what is late and where the pressure is.',
    duties: [
      { title: 'See every department', detail: 'Compare progress, load and risk across the whole floor.' },
      { title: 'Approve accounts when needed', detail: 'You can approve pending people and unblock hiring.' },
      { title: 'Challenge the forecast', detail: 'Use risk and ETA to ask the right questions early.' },
      { title: 'Revoke work when needed', detail: 'Take assigned tasks back from a department, one task or a whole week at once.' },
    ],
    startHere: [
      { label: 'Insights', to: '/insights' },
      { label: 'Department status', to: '/' },
      { label: 'Pending approvals', to: '/admin/users' },
    ],
    accent: 'from-sky-500 via-sky-600 to-blue-800',
    chip: 'bg-sky-100 text-sky-800',
  },
  hod: {
    tagline: 'Leads one department',
    purpose:
      'You own delivery for your department. You add your own members, report progress on the work assigned to you, and flag when the plan stops being realistic.',
    duties: [
      { title: 'Lead your department', detail: 'Add members to your own department and keep the roster right.' },
      { title: 'Report progress', detail: 'Record completed units as work leaves the floor.' },
      { title: 'Escalate early', detail: 'Mention management on a task before the deadline is missed.' },
      { title: 'Protect the plan', detail: 'Keep planned dates honest rather than optimistic.' },
    ],
    startHere: [
      { label: 'Your department tasks', to: '/' },
      { label: 'Add a member', to: '/people/add' },
      { label: 'Your team', to: '/people' },
    ],
    accent: 'from-emerald-500 via-emerald-600 to-teal-800',
    chip: 'bg-emerald-100 text-emerald-800',
  },
  member: {
    tagline: 'Does the work on the floor',
    purpose:
      'Your job is simple and important: see what is assigned to you, report what you completed, and raise a hand when something is blocking you.',
    duties: [
      { title: 'Work your queue', detail: 'Your dashboard shows what is open, in progress and late.' },
      { title: 'Report progress', detail: 'Log completed units on the task detail page.' },
      { title: 'Keep notes clear', detail: 'A short note on each report saves a phone call later.' },
      { title: 'Ask for help', detail: 'Mention a manager when a task is at risk.' },
    ],
    startHere: [
      { label: 'My tasks', to: '/' },
      { label: 'Alerts', to: '/notifications' },
      { label: 'Account', to: '/account' },
    ],
    accent: 'from-stone-500 via-stone-600 to-stone-800',
    chip: 'bg-stone-100 text-stone-700',
  },
}

export function roleProfile(role: UserRole | undefined): RoleProfile {
  return ROLE_PROFILES[role ?? 'member'] ?? ROLE_PROFILES.member
}

// Initials for avatars, tolerant of missing names.
export function initialsOf(name: string | null | undefined, email: string | null | undefined): string {
  const source = name?.trim() || email || '?'
  return source
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')
}
