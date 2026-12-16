import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { TaskWithDepartment } from '../lib/types'
import { supabase } from '../lib/supabase'

export function todayKeyInTz(tz = 'Asia/Kolkata'): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

// Shows the daily popup once per day (Asia/Kolkata date) while the
// user still has incomplete tasks.
export function useDailyPopup(incompleteTasks: TaskWithDepartment[]) {
  const today = todayKeyInTz()
  const qc = useQueryClient()

  const { data: ack, isLoading } = useQuery({
    queryKey: ['popup-ack', today],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('daily_popup_ack')
        .select('user_id, ack_date')
        .eq('ack_date', today)
        .maybeSingle()
      if (error) throw error
      return data
    },
  })

  const ackMutation = useMutation({
    mutationFn: async () => {
      const { data: user } = await supabase.auth.getUser()
      const { error } = await supabase
        .from('daily_popup_ack')
        .insert({ user_id: user.user!.id, ack_date: today })
      if (error && error.code !== '23505') throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['popup-ack', today] }),
  })

  return {
    show: !isLoading && !ack && incompleteTasks.length > 0,
    acknowledge: () => ackMutation.mutateAsync(),
    tasks: incompleteTasks,
  }
}
