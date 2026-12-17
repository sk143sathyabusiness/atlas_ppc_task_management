import { useQuery } from '@tanstack/react-query'
import type { AuditLogRow, NotificationLogRow, NotificationType } from '../lib/types'
import { supabase } from '../lib/supabase'

export type ChannelFilter =
  | 'all'
  | 'in_app'
  | 'email_sent'
  | 'email_failed'
  | 'email_skipped'
  | 'whatsapp'

export interface NotificationLogFilters {
  type?: NotificationType | 'all'
  channel?: ChannelFilter
  search?: string
  limit?: number
}

const CHANNEL_COLUMN: Record<Exclude<ChannelFilter, 'all'>, [string, string]> = {
  in_app: ['dispatch->>in_app', 'delivered'],
  email_sent: ['dispatch->>email', 'sent'],
  email_failed: ['dispatch->>email', 'failed'],
  email_skipped: ['dispatch->>email', 'skipped'],
  whatsapp: ['dispatch->>whatsapp', 'sent'],
}

export function useNotificationLog({
  type = 'all',
  channel = 'all',
  search = '',
  limit = 50,
}: NotificationLogFilters = {}) {
  return useQuery({
    queryKey: ['notification-log', { type, channel, search, limit }],
    queryFn: async (): Promise<NotificationLogRow[]> => {
      const embed = search
        ? 'profiles!inner(full_name, email, role, department_id)'
        : 'profiles(full_name, email, role, department_id)'
      let query = supabase
        .from('notifications')
        .select(`*, ${embed}`)
        .order('created_at', { ascending: false })
        .limit(limit)
      if (type !== 'all') query = query.eq('type', type)
      if (channel !== 'all') {
        const [column, value] = CHANNEL_COLUMN[channel]
        query = query.eq(column, value)
      }
      if (search) query = query.ilike('profiles.email', `%${search}%`)
      const { data, error } = await query
      if (error) throw error
      return data as never
    },
  })
}

export function useAuditLog({ entity = 'all', limit = 50 }: { entity?: string; limit?: number } = {}) {
  return useQuery({
    queryKey: ['audit-log', { entity, limit }],
    queryFn: async (): Promise<AuditLogRow[]> => {
      let query = supabase
        .from('admin_audit_log')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit)
      if (entity !== 'all') query = query.eq('entity', entity)
      const { data, error } = await query
      if (error) throw error
      return data as AuditLogRow[]
    },
  })
}
