import type { IconName } from '../components/icons'

export interface NavItem {
  to: string
  label: string
  icon: IconName
  /** Short line shown under the label in the command palette / mobile sheet. */
  hint: string
  end?: boolean
  /** Permission codes; any one of them unlocks the item. Empty = everyone. */
  anyOf?: string[]
}

export interface NavGroup {
  id: string
  label: string
  items: NavItem[]
}

const PEOPLE_RIGHTS = [
  'users.add',
  'users.approve',
  'users.role',
  'users.department',
  'users.remove',
]

// The main workspace: what everyone needs, every day.
export const WORKSPACE_NAV: NavItem[] = [
  {
    to: '/',
    label: 'Dashboard',
    icon: 'dashboard',
    hint: 'Live production floor and your tasks',
    end: true,
  },
  {
    to: '/production',
    label: 'Production',
    icon: 'building',
    hint: 'PO balances, trip handovers and ex-factory alerts',
  },
  {
    to: '/tasks',
    label: 'Tasks',
    icon: 'checkCircle',
    hint: 'Review production assignments, assignees and ETAs',
    end: true,
  },
  {
    to: '/po-tracker',
    label: 'PO tracker',
    icon: 'target',
    hint: 'Five checks per PO against ex-factory, with alerts and ageing',
  },
  {
    to: '/reports',
    label: 'Reports',
    icon: 'activity',
    hint: 'Check article progress and assign follow-up work',
  },
  {
    to: '/insights',
    label: 'Insights',
    icon: 'insights',
    hint: 'Forecasts, risk and department workload',
  },
  {
    to: '/import-plan',
    label: 'Import plan',
    icon: 'layers',
    hint: 'Upload four files to preview production tasks',
    anyOf: ['tasks.create'],
  },
  {
    to: '/import',
    label: 'Factory plan only',
    icon: 'layers',
    hint: 'Turn the factory plan workbook into tasks',
    anyOf: ['tasks.create'],
  },
  {
    to: '/revoke',
    label: 'Revoke tasks',
    icon: 'revoke',
    hint: 'Take assigned tasks back, one or in bulk',
    anyOf: ['tasks.revoke'],
  },
  {
    to: '/notifications',
    label: 'Alerts',
    icon: 'bell',
    hint: 'Everything the system sent you',
  },
  {
    to: '/people',
    label: 'People',
    icon: 'users',
    hint: 'Add people, approve accounts, set roles',
    anyOf: PEOPLE_RIGHTS,
  },
]

// The Admin area, in the order it is normally worked through.
export const ADMIN_NAV: NavItem[] = [
  {
    to: '/admin',
    label: 'Overview',
    icon: 'grid',
    hint: 'One screen for the whole operation',
    end: true,
    anyOf: ['admin.access'],
  },
  {
    to: '/admin/users',
    label: 'Users & roles',
    icon: 'users',
    hint: 'Accounts, approvals and role assignment',
    anyOf: PEOPLE_RIGHTS,
  },
  {
    to: '/admin/departments',
    label: 'Departments',
    icon: 'building',
    hint: 'Production stages and daily capacity',
    anyOf: ['departments.manage'],
  },
  {
    to: '/admin/calendar',
    label: 'Working calendar',
    icon: 'calendar',
    hint: 'Workdays, holidays and capacity',
    anyOf: ['calendar.manage'],
  },
  {
    to: '/admin/escalation',
    label: 'Escalation',
    icon: 'alert',
    hint: 'Rules that climb the chain when work slips',
    anyOf: ['escalation.manage'],
  },
  {
    to: '/admin/activity',
    label: 'Activity',
    icon: 'activity',
    hint: 'Every progress report as it happened',
    anyOf: ['admin.access'],
  },
  {
    to: '/admin/logs',
    label: 'Message logs',
    icon: 'inbox',
    hint: 'Notification delivery and audit trail',
    anyOf: ['logs.view'],
  },
  {
    to: '/admin/rights',
    label: 'Rights',
    icon: 'key',
    hint: 'Grant and revoke individual permissions',
    anyOf: ['permissions.manage'],
  },
  {
    to: '/admin/archive',
    label: 'Archive',
    icon: 'archive',
    hint: 'Completed and cancelled tasks',
    anyOf: ['admin.access'],
  },
]

export function visibleItems(items: NavItem[], has: (code: string) => boolean): NavItem[] {
  return items.filter((i) => !i.anyOf || i.anyOf.some((code) => has(code)))
}
