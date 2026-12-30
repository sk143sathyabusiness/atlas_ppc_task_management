import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { serviceRoleKey } from './serviceKey.ts'

export function adminClient(): SupabaseClient {
  return createClient(
    Deno.env.get('SUPABASE_URL')!,
    serviceRoleKey(),
    { auth: { persistSession: false } },
  )
}
