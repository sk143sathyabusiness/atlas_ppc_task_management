import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TaskWithDepartment } from '../lib/types'
import { supabase } from '../lib/supabase'

export interface TaskFilters {
  departmentId?: string
  status?: string
}

export function useTasks(filters: TaskFilters = {}) {
  return useQuery({
    queryKey: ['tasks', filters],
    queryFn: async (): Promise<TaskWithDepartment[]> => {
      let q = supabase
        .from('tasks')
        .select('*, departments(id, name, code)')
        .order('priority', { ascending: true })
        .order('planned_end', { ascending: true, nullsFirst: false })
      if (filters.departmentId) q = q.eq('department_id', filters.departmentId)
      if (filters.status) q = q.eq('status', filters.status)
      const { data, error } = await q
      if (error) throw error
      return data as TaskWithDepartment[]
    },
  })
}

export interface NewTask {
  title: string
  style_ref: string | null
  quantity: number
  department_id: string
  priority: number
  planned_start: string | null
  planned_end: string | null
}

export function useCreateTask() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (task: NewTask) => {
      const { data: user } = await supabase.auth.getUser()
      const { error } = await supabase.from('tasks').insert({ ...task, created_by: user.user!.id })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['tasks'] }),
  })
}

export function useUpdateTask() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...patch }: { id: string } & Partial<NewTask> & { status?: string }) => {
      const { error } = await supabase.from('tasks').update(patch).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tasks'] })
      qc.invalidateQueries({ queryKey: ['task'] })
    },
  })
}

export function useDeleteTask() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('tasks').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tasks'] })
      qc.invalidateQueries({ queryKey: ['task'] })
    },
  })
}

export function useReportProgress() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ taskId, delta, note }: { taskId: string; delta: number; note?: string }) => {
      const { data: user } = await supabase.auth.getUser()
      const { error } = await supabase.from('task_progress').insert({
        task_id: taskId,
        delta_units: delta,
        reported_by: user.user!.id,
        note: note ?? null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tasks'] })
      qc.invalidateQueries({ queryKey: ['task'] })
      qc.invalidateQueries({ queryKey: ['task-progress'] })
    },
  })
}
