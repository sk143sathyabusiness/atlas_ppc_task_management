import { createClient } from 'npm:@supabase/supabase-js@2'
import { adminClient } from '../_shared/supabase.ts'
import { corsHeaders, json } from '../_shared/http.ts'

// Invites a user by email (PPC only). Body: { email, role?, department_id? }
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
  const callerRole = profile?.role as string | undefined
  const { data: canInvite } = await userClient.rpc('has_permission', { perm: 'users.invite' })
  if (!callerRole || !canInvite) {
    return json({ error: 'forbidden: users.invite permission required' }, 403)
  }

  let body: { email?: string; role?: string; department_id?: string | null }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'invalid JSON body' }, 400)
  }
  if (!body.email) return json({ error: 'email is required' }, 400)

  const assignable: Record<string, string[]> = {
    master_admin: ['master_admin', 'admin', 'ppc', 'management', 'hod', 'member'],
    admin: ['ppc', 'management', 'hod', 'member'],
    ppc: ['hod', 'member'],
  }
  const role = body.role ?? 'member'
  if (!assignable[callerRole].includes(role)) {
    return json({ error: `forbidden: ${callerRole} cannot assign role ${role}` }, 403)
  }

  const siteUrl = Deno.env.get('SITE_URL') ?? 'http://localhost:5173'
  const { data, error } = await admin.auth.admin.inviteUserByEmail(body.email, {
    redirectTo: siteUrl,
  })
  if (error) return json({ error: error.message }, 400)

  if (data.user) {
    const { error: updateError } = await admin
      .from('profiles')
      .update({
        role,
        status: 'approved',
        ...(body.department_id !== undefined ? { department_id: body.department_id } : {}),
      })
      .eq('id', data.user.id)
    if (updateError) return json({ error: updateError.message, invited: body.email }, 500)
  }

  return json({ invited: body.email })
})
