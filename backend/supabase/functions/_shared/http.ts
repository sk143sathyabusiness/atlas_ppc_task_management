import { serviceRoleKey } from './serviceKey.ts'

const DEFAULT_ALLOWED_ORIGINS = [
  'https://tasks.atlasppcworkflow.dpdns.org',
  'http://localhost:5173',
]

function allowedOrigins(): string[] {
  const raw = Deno.env.get('ALLOWED_ORIGINS') ?? Deno.env.get('FRONTEND_ORIGIN') ?? ''
  const parsed = raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean)
  return parsed.length ? parsed : DEFAULT_ALLOWED_ORIGINS
}

// Browser CORS headers are emitted only for known app origins.
export function corsHeaders(req?: Request): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
  const origin = req?.headers.get('Origin')?.trim().replace(/\/$/, '')
  if (origin && allowedOrigins().includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin
  }
  return headers
}

export function json(body: unknown, status = 200, req?: Request): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

function safeEqual(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a)
  const right = new TextEncoder().encode(b)
  if (left.length !== right.length) return false
  let diff = 0
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i]
  return diff === 0
}

// True only when the caller presents the project's service-role key
// (cron invocations). Decoding an unsigned JWT payload is never trusted.
export function isServiceRole(req: Request): boolean {
  const expected = serviceRoleKey()
  if (!expected) return false
  const header = (req.headers.get('Authorization') ?? '').trim()
  const match = /^Bearer\s+(.+)$/i.exec(header)
  if (!match) return false
  return safeEqual(match[1].trim(), expected)
}
