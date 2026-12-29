import { createClient } from 'npm:@supabase/supabase-js@2'
import { adminClient } from '../_shared/supabase.ts'
import { corsHeaders, json } from '../_shared/http.ts'

// Deletes a user (requires the users.remove permission). Body: { user_id }
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  const reply = (body: unknown, status = 200) => json(body, status, req)
  if (req.method !== 'POST') return reply({ error: 'method not allowed' }, 405)

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return reply({ error: 'unauthorized' }, 401)

  const userClient = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: authHeader } } },
  )
  const { data: { user } } = await userClient.auth.getUser()
  if (!user) return reply({ error: 'unauthorized' }, 401)

  const { data: canRemove } = await userClient.rpc('has_permission', { perm: 'users.remove' })
  if (!canRemove) return reply({ error: 'forbidden: users.remove permission required' }, 403)

  const { data: isMasterAdmin } = await userClient.rpc('is_master_admin')
  const admin = adminClient()

  let body: { user_id?: string }
  try {
    const parsed = await req.json()
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return reply({ error: 'invalid JSON body' }, 400)
    }
    body = parsed as typeof body
  } catch {
    return reply({ error: 'invalid JSON body' }, 400)
  }
  if (!body.user_id) return reply({ error: 'user_id is required' }, 400)
  if (body.user_id === user.id) return reply({ error: 'cannot delete yourself' }, 400)

  const { data: target } = await admin
    .from('profiles')
    .select('role')
    .eq('id', body.user_id)
    .maybeSingle()
  if ((target?.role === 'admin' || target?.role === 'master_admin') && !isMasterAdmin) {
    return reply({ error: 'forbidden: only a master admin can remove an admin' }, 403)
  }

  const { error } = await admin.auth.admin.deleteUser(body.user_id)
  if (error) return reply({ error: error.message }, 400)
  return reply({ deleted: body.user_id })
})
