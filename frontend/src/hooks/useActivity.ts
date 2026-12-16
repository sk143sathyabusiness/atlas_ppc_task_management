import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'

interface ActivityRow {
  id: string
  delta_units: number
  created_at: string
  note: string | null
  tasks: { title: string } | null
  profiles: { full_name: string | null; email: string } | null
}

export function useActivity(limit = 25) {
  return useQuery({
    queryKey: ['activity', limit],
    queryFn: async (): Promise<ActivityRow[]> => {
      const { data, error } = await supabase
        .from('task_progress')
        .select('id, delta_units, created_at, note, tasks(title), profiles(full_name, email)')
        .order('created_at', { ascending: false })
        .limit(limit)
      if (error) throw error
      return data as never
    },
  })
}

export function useArchivedTasks() {
  return useQuery({
    queryKey: ['archived-tasks'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('tasks')
        .select('*, departments(id, name, code)')
        .in('status', ['completed', 'cancelled'])
        .order('updated_at', { ascending: false })
        .limit(200)
      if (error) throw error
      return data
    },
  })
}
