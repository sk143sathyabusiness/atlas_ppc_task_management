import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

// Gmail consumer accounts allow about 500 recipients per day. Leave headroom
// for Auth mail, PPC alert emails, and clock differences. The budget is
// rolling over 24 hours so it cannot be exceeded regardless of reset time.
export const ROLLING_EMAIL_LIMIT = 450

export async function remainingEmailBudget(
  admin: SupabaseClient,
  now: Date = new Date(),
): Promise<number> {
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString()
  const [notifications, ppc] = await Promise.all([
    admin
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .contains('dispatch', { email: 'sent' })
      .gte('created_at', since),
    admin
      .from('ppc_notifications')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'sent')
      .gte('sent_at', since),
  ])

  if (notifications.error || ppc.error) {
    console.error('email budget query failed', {
      notifications: notifications.error?.message,
      ppc: ppc.error?.message,
    })
    return 0
  }

  const used = (notifications.count ?? 0) + (ppc.count ?? 0)
  return Math.max(0, ROLLING_EMAIL_LIMIT - used)
}

export function applyEmailBudget<T extends { email?: string | null }>(
  jobs: T[],
  budget: number,
): T[] {
  return jobs.map((job, index) => (index < budget ? job : { ...job, email: null }))
}
