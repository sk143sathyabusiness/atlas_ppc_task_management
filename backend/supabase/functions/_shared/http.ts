export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

// True when the caller presents the service-role key (cron invocations).
export function isServiceRole(req: Request): boolean {
  const header = req.headers.get('Authorization') ?? ''
  const token = header.replace(/^Bearer /i, '')
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const claims = JSON.parse(atob(payload))
    return claims.role === 'service_role'
  } catch {
    return false
  }
}
