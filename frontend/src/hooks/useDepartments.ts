import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Department } from '../lib/types'
import { supabase } from '../lib/supabase'

export function useDepartments() {
  return useQuery({
    queryKey: ['departments'],
    queryFn: async (): Promise<Department[]> => {
      const { data, error } = await supabase.from('departments').select('*').order('name')
      if (error) throw error
      return data as Department[]
    },
  })
}

export function useUpsertDepartment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (dept: Partial<Department> & { name: string; code: string }) => {
      const { error } = dept.id
        ? await supabase.from('departments').update(dept).eq('id', dept.id)
        : await supabase.from('departments').insert(dept)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['departments'] }),
  })
}

export function useDeleteDepartment() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('departments').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['departments'] }),
  })
}
