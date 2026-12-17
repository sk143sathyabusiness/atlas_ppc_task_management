import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'
import { notificationVisual } from './ppcVisual'
import { useAuth } from '../hooks/useAuth'
import { useToast } from '../components/ToastStack'
import type { AppNotification } from './types'

// Subscribes to realtime notification inserts for the current user and
// pushes a toast for each one.
export function useRealtimeNotifications() {
  const { session } = useAuth()
  const qc = useQueryClient()
  const { push } = useToast()
  const userId = session?.user.id

  useEffect(() => {
    if (!userId) return
    const channel = supabase
      .channel(`notifications:${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        (payload) => {
          const n = payload.new as AppNotification
          push({ title: n.title, body: n.body ?? undefined, state: notificationVisual(n.type) })
          qc.invalidateQueries({ queryKey: ['notifications'] })
        },
      )
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [userId, qc, push])
}

// Subscribes to task and progress changes so every dashboard view refreshes
// live when anyone creates, edits or reports on a task.
export function useRealtimeTasks() {
  const qc = useQueryClient()

  useEffect(() => {
    const channel = supabase
      .channel('tasks-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, () => {
        qc.invalidateQueries({ queryKey: ['tasks'] })
        qc.invalidateQueries({ queryKey: ['task'] })
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'task_progress' }, () => {
        qc.invalidateQueries({ queryKey: ['tasks'] })
        qc.invalidateQueries({ queryKey: ['task'] })
        qc.invalidateQueries({ queryKey: ['task-progress'] })
        qc.invalidateQueries({ queryKey: ['activity'] })
      })
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [qc])
}
