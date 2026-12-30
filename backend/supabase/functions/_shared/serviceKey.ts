// Privileged server-side key for admin clients and cron authentication.
// Prefer the explicit secret so a stale platform-injected key cannot break
// authenticated pg_cron calls or admin database operations.
export function serviceRoleKey(): string {
  return (Deno.env.get('ATLAS_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim()
}
