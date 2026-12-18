import { createClient } from 'npm:@supabase/supabase-js@2'
import { adminClient } from '../_shared/supabase.ts'
import { corsHeaders, json } from '../_shared/http.ts'
import { checkEmail, roleDepartmentConflict } from '../_shared/emailStandard.ts'

// Adds a person directly (no invite email). Body: { email, role?, department_id?, full_name? }
// Requires users.add. Accounts are only auto-approved when the caller can
// also approve (users.approve); otherwise they wait for approval.
// Added people sign in with a magic link, Google, or a password they set.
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
  const { data: profile } = await admin
    .from('profiles')
    .select('role, department_id')
    .eq('id', user.id)
    .single()
  const callerRole = profile?.role as string | undefined

  const { data: canAdd } = await userClient.rpc('has_permission', { perm: 'users.add' })
  if (!callerRole || !canAdd) {
    return json({ error: 'forbidden: users.add permission required' }, 403)
  }
  const { data: canApprove } = await userClient.rpc('has_permission', { perm: 'users.approve' })

  let body: { email?: string; role?: string; department_id?: string | null; full_name?: string; password?: string }
  try {
    body = await req.json()
  } catch {
    return json({ error: 'invalid JSON body' }, 400)
  }
  if (!body.email) return json({ error: 'email is required' }, 400)

  const password = body.password?.trim() || undefined
  if (password !== undefined && password.length < 8) {
    return json({ error: 'password must be at least 8 characters' }, 400)
  }

  const assignable: Record<string, string[]> = {
    master_admin: ['master_admin', 'admin', 'ppc', 'management', 'hod', 'member'],
    admin: ['ppc', 'management', 'hod', 'member'],
    ppc: ['hod', 'member'],
    hod: ['member'],
    member: ['member'],
  }
  const role = body.role ?? 'member'
  if (!(assignable[callerRole] ?? []).includes(role)) {
    return json({ error: `forbidden: ${callerRole} cannot assign role ${role}` }, 403)
  }

  // HODs may only add members into their own department.
  let departmentId = body.department_id ?? null
  if (callerRole === 'hod') {
    if (!profile?.department_id) return json({ error: 'your account has no department' }, 400)
    if (body.department_id && body.department_id !== profile.department_id) {
      return json({ error: 'HODs can only add members to their own department' }, 403)
    }
    departmentId = profile.department_id
  }

  const fullName = body.full_name?.trim() || null

  // Atlas mail standard: @atlas.com only, "_ppc" for the PPC department,
  // otherwise "_<department>_<code>" (e.g. "_cutting_a3").
  const { data: dept } = departmentId
    ? await admin.from('departments').select('name, code').eq('id', departmentId).maybeSingle()
    : { data: null }
  const conflict = roleDepartmentConflict(role, dept)
  if (conflict) return json({ error: conflict }, 400)
  const emailCheck = checkEmail(body.email, dept, fullName ?? '')
  if (!emailCheck.ok) {
    return json({ error: emailCheck.reason ?? 'invalid email', suggestion: emailCheck.suggestion }, 400)
  }

  const { data, error } = await admin.auth.admin.createUser({
    email: body.email,
    email_confirm: true,
    ...(password ? { password } : {}),
    ...(fullName ? { user_metadata: { full_name: fullName } } : {}),
  })
  if (error) return json({ error: error.message }, 400)

  const status = canApprove ? 'approved' : 'pending'
  const { error: updateError } = await admin
    .from('profiles')
    .update({
      role,
      status,
      department_id: departmentId,
      ...(fullName ? { full_name: fullName } : {}),
    })
    .eq('id', data.user.id)
  if (updateError) return json({ error: updateError.message, added: body.email }, 500)

  return json({ added: body.email, status })
})
