import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Profile } from '../lib/types'
import { supabase } from '../lib/supabase'

export function useMentionCandidates() {
  return useQuery({
    queryKey: ['mention-candidates'],
    queryFn: async (): Promise<Profile[]> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .in('role', ['management', 'ppc'])
        .order('full_name')
      if (error) throw error
      return data as Profile[]
    },
  })
}

export function useTaskMentions(taskId: string | undefined) {
  return useQuery({
    queryKey: ['task-mentions', taskId],
    enabled: !!taskId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('task_mentions')
        .select('id, mentioned_user_id, profiles!task_mentions_mentioned_user_id_fkey(full_name, email)')
        .eq('task_id', taskId!)
      if (error) throw error
      return data as unknown as { id: string; mentioned_user_id: string; profiles: { full_name: string | null; email: string } | null }[]
    },
  })
}

export function useAddMention(taskId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (mentionedUserId: string) => {
      const { data: user } = await supabase.auth.getUser()
      const { error } = await supabase.from('task_mentions').insert({
        task_id: taskId,
        mentioned_user_id: mentionedUserId,
        mentioned_by: user.user!.id,
      })
      if (error && error.code !== '23505') throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['task-mentions', taskId] }),
  })
}
