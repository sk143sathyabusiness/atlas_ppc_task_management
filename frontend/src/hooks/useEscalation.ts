import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { EscalationRule, UserRole } from '../lib/types'
import { supabase } from '../lib/supabase'

export function useEscalationRules() {
  return useQuery({
    queryKey: ['escalation-rules'],
    queryFn: async (): Promise<EscalationRule[]> => {
      const { data, error } = await supabase.from('escalation_rules').select('*').order('created_at')
      if (error) throw error
      return data as EscalationRule[]
    },
  })
}

export function useUpsertRule() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (rule: { id?: string; name: string; rule_type: EscalationRule['rule_type']; delay_workdays: number; notify_role: UserRole; notify_creator: boolean; enabled: boolean }) => {
      const { error } = rule.id
        ? await supabase.from('escalation_rules').update(rule).eq('id', rule.id)
        : await supabase.from('escalation_rules').insert(rule)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['escalation-rules'] }),
  })
}

export function useDeleteRule() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('escalation_rules').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['escalation-rules'] }),
  })
}
