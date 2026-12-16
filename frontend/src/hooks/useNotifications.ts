import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { AppNotification, NotificationType } from '../lib/types'
import { supabase } from '../lib/supabase'

export function useNotifications() {
  return useQuery({
    queryKey: ['notifications'],
    queryFn: async (): Promise<AppNotification[]> => {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50)
      if (error) throw error
      return data as AppNotification[]
    },
  })
}

export interface NotificationFilters {
  type?: NotificationType | 'all'
  unreadOnly?: boolean
  limit?: number
}

export function useNotificationsPage({ type = 'all', unreadOnly = false, limit = 50 }: NotificationFilters = {}) {
  return useQuery({
    queryKey: ['notifications', 'page', { type, unreadOnly, limit }],
    queryFn: async (): Promise<AppNotification[]> => {
      let query = supabase
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit)
      if (type !== 'all') query = query.eq('type', type)
      if (unreadOnly) query = query.is('read_at', null)
      const { data, error } = await query
      if (error) throw error
      return data as AppNotification[]
    },
  })
}

export function useMarkRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  })
}

export function useMarkAllRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .is('read_at', null)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  })
}
