import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Profile, UserRole } from '../lib/types'
import { supabase } from '../lib/supabase'

export function useProfiles() {
  return useQuery({
    queryKey: ['profiles'],
    queryFn: async (): Promise<Profile[]> => {
      const { data, error } = await supabase.from('profiles').select('*').order('email')
      if (error) throw error
      return data as Profile[]
    },
  })
}

export function useAddUser() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: { email: string; role: UserRole; department_id: string | null; full_name?: string; password?: string }) => {
      const { data, error } = await supabase.functions.invoke('add-user', { body: input })
      if (error) throw error
      if (data?.error) throw new Error(data.error)
      return data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['profiles'] }),
  })
}

export function useUpdateProfile() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...patch }: Partial<Profile> & { id: string }) => {
      const { error } = await supabase.from('profiles').update(patch).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['profiles'] }),
  })
}

export function useDeleteUser() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (userId: string) => {
      const { data, error } = await supabase.functions.invoke('delete-user', { body: { user_id: userId } })
      if (error) throw error
      if (data?.error) throw new Error(data.error)
      return data
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['profiles'] }),
  })
}
