import { useQuery } from '@tanstack/react-query'
import type { TaskProgress, TaskWithDepartment } from '../lib/types'
import { supabase } from '../lib/supabase'

export function useTask(id: string | undefined) {
  return useQuery({
    queryKey: ['task', id],
    enabled: !!id,
    queryFn: async (): Promise<TaskWithDepartment> => {
      const { data, error } = await supabase
        .from('tasks')
        .select('*, departments(id, name, code)')
        .eq('id', id!)
        .single()
      if (error) throw error
      return data as TaskWithDepartment
    },
  })
}

export function useTaskProgress(taskId: string | undefined) {
  return useQuery({
    queryKey: ['task-progress', taskId],
    enabled: !!taskId,
    queryFn: async (): Promise<(TaskProgress & { profiles: { full_name: string | null; email: string } | null })[]> => {
      const { data, error } = await supabase
        .from('task_progress')
        .select('*, profiles(full_name, email)')
        .eq('task_id', taskId!)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data as never
    },
  })
}
