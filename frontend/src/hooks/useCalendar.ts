import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { WorkingCalendarRow } from '../lib/types'
import { supabase } from '../lib/supabase'

export function useCalendar() {
  return useQuery({
    queryKey: ['calendar'],
    queryFn: async (): Promise<WorkingCalendarRow[]> => {
      const { data, error } = await supabase.from('working_calendar').select('*').order('date')
      if (error) throw error
      return data as WorkingCalendarRow[]
    },
  })
}

export function useSetWorkday() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (row: { date: string; is_workday: boolean; note?: string | null }) => {
      const { data: user } = await supabase.auth.getUser()
      const { error } = await supabase
        .from('working_calendar')
        .upsert({ ...row, updated_by: user.user?.id })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['calendar'] }),
  })
}

export function useClearWorkday() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (date: string) => {
      const { error } = await supabase.from('working_calendar').delete().eq('date', date)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['calendar'] }),
  })
}
