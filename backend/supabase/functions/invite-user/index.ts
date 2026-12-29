import { createClient } from 'npm:@supabase/supabase-js@2'
import { adminClient } from '../_shared/supabase.ts'
import { corsHeaders, json } from '../_shared/http.ts'
import { checkEmail, roleDepartmentConflict } from '../_shared/emailStandard.ts'

// Sends an invite email. Body: { email, role?, department_id? }
// Requires users.add. Accounts are only auto-approved when the caller can
// also approve (users.approve); otherwise they wait for approval.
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

  const admin = adminClient()
  const { data: profile } = await admin
    .from('profiles')
    .select('role, department_id')
    .eq('id', user.id)
    .single()
  const callerRole = profile?.role as string | undefined

  const { data: canAdd } = await userClient.rpc('has_permission', { perm: 'users.add' })
  if (!callerRole || !canAdd) {
    return reply({ error: 'forbidden: users.add permission required' }, 403)
  }
  const { data: canApprove } = await userClient.rpc('has_permission', { perm: 'users.approve' })

  let body: { email?: string; role?: string; department_id?: string | null }
  try {
    const parsed = await req.json()
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return reply({ error: 'invalid JSON body' }, 400)
    }
    body = parsed as typeof body
  } catch {
    return reply({ error: 'invalid JSON body' }, 400)
  }
  const email = (body.email ?? '').trim().toLowerCase()
  if (!email) return reply({ error: 'email is required' }, 400)

  const assignable: Record<string, string[]> = {
    master_admin: ['master_admin', 'admin', 'ppc', 'management', 'hod', 'member'],
    admin: ['ppc', 'management', 'hod', 'member'],
    ppc: ['hod', 'member'],
    hod: ['member'],
    member: ['member'],
  }
  const role = body.role ?? 'member'
  if (!(assignable[callerRole] ?? []).includes(role)) {
    return reply({ error: `forbidden: ${callerRole} cannot assign role ${role}` }, 403)
  }

  // HODs may only add members into their own department.
  let departmentId = body.department_id ?? null
  if (callerRole === 'hod') {
    if (!profile?.department_id) return reply({ error: 'your account has no department' }, 400)
    if (body.department_id && body.department_id !== profile.department_id) {
      return reply({ error: 'HODs can only add members to their own department' }, 403)
    }
    departmentId = profile.department_id
  }

  const { data: dept } = departmentId
    ? await admin.from('departments').select('name, code').eq('id', departmentId).maybeSingle()
    : { data: null }
  const conflict = roleDepartmentConflict(role, dept)
  if (conflict) return reply({ error: conflict }, 400)
  const emailCheck = checkEmail(email, dept, '')
  if (!emailCheck.ok) {
    return reply({ error: emailCheck.reason ?? 'invalid email', suggestion: emailCheck.suggestion }, 400)
  }

  const siteUrl = Deno.env.get('SITE_URL') ?? 'http://localhost:5173'
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: siteUrl,
  })
  if (error) return reply({ error: error.message }, 400)

  const status = canApprove ? 'approved' : 'pending'
  if (data.user) {
    const { error: updateError } = await admin
      .from('profiles')
      .update({ role, status, department_id: departmentId })
      .eq('id', data.user.id)
    if (updateError) {
      await admin.auth.admin.deleteUser(data.user.id).catch(() => undefined)
      return reply({ error: updateError.message, invited: email }, 500)
    }
  }

  return reply({ invited: email, status })
})
