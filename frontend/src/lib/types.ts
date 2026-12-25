export type UserRole = 'master_admin' | 'admin' | 'ppc' | 'management' | 'hod' | 'member'
export type ProfileStatus = 'pending' | 'approved' | 'suspended'
export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled'
export type NotificationType =
  | 'assigned'
  | 'daily_digest'
  | 'task_reminder'
  | 'escalation'
  | 'mention'
  | 'progress_update'
  | 'security'
  | 'revoked'

export interface Profile {
  id: string
  email: string
  full_name: string | null
  role: UserRole
  status: ProfileStatus
  department_id: string | null
  created_at: string
}

export interface Department {
  id: string
  name: string
  code: string
  daily_capacity_units: number
  is_assignable: boolean
  created_at: string
}

export interface Task {
  production_line_id?: string | null
  id: string
  title: string
  style_ref: string | null
  quantity: number
  done: number
  status: TaskStatus
  priority: number
  department_id: string
  planned_start: string | null
  planned_end: string | null
  created_by: string
  last_reminder_at: string | null
  completed_at: string | null
  revoked_at: string | null
  revoked_by: string | null
  revoke_reason: string | null
  created_at: string
  updated_at: string
}

export interface TaskWithDepartment extends Task {
  departments: Pick<Department, 'id' | 'name' | 'code'> | null
}

export interface TaskProgress {
  id: string
  task_id: string
  delta_units: number
  reported_by: string
  note: string | null
  created_at: string
}

export interface AppNotification {
  id: string
  user_id: string
  type: NotificationType
  task_id: string | null
  title: string
  body: string | null
  read_at: string | null
  dispatch: Record<string, string>
  created_at: string
}

export interface EscalationRule {
  id: string
  name: string
  rule_type: 'overdue' | 'no_progress' | 'behind_plan'
  delay_workdays: number
  notify_role: UserRole
  notify_creator: boolean
  enabled: boolean
  created_at: string
}

export interface WorkingCalendarRow {
  date: string
  is_workday: boolean
  note: string | null
}

export interface NotificationLogRow extends AppNotification {
  profiles: Pick<Profile, 'full_name' | 'email' | 'role' | 'department_id'> | null
}

export interface AuditLogRow {
  id: string
  actor_id: string | null
  actor_email: string | null
  action: string
  entity: string
  entity_id: string | null
  details: Record<string, unknown>
  created_at: string
}

export interface Permission {
  code: string
  label: string
  group_name: string
  description: string
  default_roles: UserRole[]
}

export interface UserPermission {
  user_id: string
  permission: string
  granted_by: string | null
  granted_at: string
}
