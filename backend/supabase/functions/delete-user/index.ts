import { createClient } from 'npm:@supabase/supabase-js@2'
import { adminClient } from '../_shared/supabase.ts'
import { corsHeaders, json } from '../_shared/http.ts'

// Deletes a user (master admin only). Body: { user_id }
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json({ error: 'unauthorized' }, 401)

  const userClient = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: authHeader } } },
  )
  const { data: { user } } = await userClient.auth.getUser()
  if (!user) return json({ error: 'unauthorized' }, 401)

  const admin = adminClient()
  const { data: profile } = await admin.from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'master_admin') return json({ error: 'forbidden: master admin only' }, 403)

  let body: { user_id?: string }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'invalid JSON body' }, 400)
  }
  if (!body.user_id) return json({ error: 'user_id is required' }, 400)
  if (body.user_id === user.id) return json({ error: 'cannot delete yourself' }, 400)

  const { error } = await admin.auth.admin.deleteUser(body.user_id)
  if (error) return json({ error: error.message }, 400)
  return json({ deleted: body.user_id })
})
