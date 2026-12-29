// Pure helpers for the PPC alert email worker. Kept free of Deno/Supabase
// imports so the same logic is unit-testable outside the Edge runtime.

export type PpcNotificationKind = 'task_released' | 'ageing_breach' | 'packing_short'

export interface PpcNotificationRow {
  id: string
  event_key: string
  kind: PpcNotificationKind
  body: string | null
  attempts?: number
}

export interface ProfileRow {
  id: string
  email: string | null
  role: string
  status?: string | null
}

export interface RenderedEmail {
  subject: string
  text: string
}

export const PPC_ALERT_ROLES = ['ppc', 'admin', 'master_admin', 'management']

function cleanEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const email = value.trim()
  if (!email || email.length > 320 || /[\r\n]/.test(email)) return null
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
  return email
}

export function parsePayload(body: string | null | undefined): Record<string, unknown> {
  if (!body) return {}
  try {
    const parsed: unknown = JSON.parse(body)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    // Malformed legacy payloads still produce a usable fallback email.
  }
  return {}
}

function textField(payload: Record<string, unknown>, key: string): string {
  const value = payload[key]
  if (typeof value === 'string') return value.trim().slice(0, 200)
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (typeof value === 'boolean') return value ? 'yes' : 'no'
  return ''
}

function label(payload: Record<string, unknown>, fallback: string): string {
  const article = textField(payload, 'article')
  const po = textField(payload, 'po')
  const buyer = textField(payload, 'buyer')
  const parts = [buyer, po ? `PO ${po}` : '', article].filter(Boolean)
  return parts.length ? parts.join(' / ') : fallback
}

export function buildSubject(line: string): string {
  // Remove CR/LF so payload data can never inject mail headers.
  const subject = line.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180)
  return `Atlas Tasks: ${subject || 'PPC alert'}`
}

export function renderNotificationEmail(row: PpcNotificationRow, payload: Record<string, unknown>): RenderedEmail {
  const kind = row.kind
  if (kind === 'task_released') {
    const name = label(payload, textField(payload, 'assignment_id') || row.event_key)
    const department = textField(payload, 'department')
    const assignee = textField(payload, 'assignee_name')
    const eta = textField(payload, 'eta')
    const lines = [
      `A production task has been released to ${assignee || 'the assignee'}.`,
      '',
      `Work: ${name}`,
      `Department: ${department || 'not set'}`,
      `Assignee: ${assignee || 'not set'}`,
      `ETA: ${eta || 'not set'}`,
    ]
    const location = [textField(payload, 'factory'), textField(payload, 'location')].filter(Boolean).join(' / ')
    if (location) lines.push(`Factory / location: ${location}`)
    const note = textField(payload, 'note')
    if (note) lines.push('', `Note: ${note}`)
    lines.push('', '-- Atlas Tasks')
    return { subject: buildSubject(`Task released: ${name}`), text: lines.join('\n') }
  }

  if (kind === 'ageing_breach') {
    const name = label(payload, textField(payload, 'article_id') || row.event_key)
    const bucket = textField(payload, 'bucket')
    const exOverdue = textField(payload, 'ex_overdue')
    const lines = [
      'An article needs follow-up because of PP ageing or ex-factory risk.',
      '',
      `Article: ${name}`,
      `PP age bucket: ${bucket || 'unknown'}`,
      `Ex-factory overdue: ${exOverdue || 'unknown'}`,
    ]
    const pp = textField(payload, 'pp') || textField(payload, 'pp_date')
    const ex = textField(payload, 'ex_factory') || textField(payload, 'ex')
    if (pp) lines.push(`PP date: ${pp}`)
    if (ex) lines.push(`Ex-factory date: ${ex}`)
    lines.push('', '-- Atlas Tasks')
    return { subject: buildSubject(`Ageing alert: ${name}`), text: lines.join('\n') }
  }

  const name = label(payload, textField(payload, 'article_id') || row.event_key)
  const lines = [
    'Packing readiness is short against the order quantity.',
    '',
    `Article: ${name}`,
    `Readiness: ${textField(payload, 'readiness') || 'short'}`,
  ]
  for (const [key, caption] of [
    ['ordered', 'Ordered'],
    ['packed', 'Packed'],
    ['goods_ready', 'Goods ready'],
    ['shipped', 'Shipped'],
  ] as const) {
    const value = textField(payload, key)
    if (value) lines.push(`${caption}: ${value}`)
  }
  lines.push('', '-- Atlas Tasks')
  return { subject: buildSubject(`Packing short: ${name}`), text: lines.join('\n') }
}

export function ppcRecipients(profiles: ProfileRow[]): string[] {
  const emails = new Set<string>()
  for (const profile of profiles) {
    if (profile.status !== undefined && profile.status !== 'approved') continue
    if (!PPC_ALERT_ROLES.includes(profile.role)) continue
    const email = cleanEmail(profile.email)
    if (email) emails.add(email.toLowerCase())
  }
  return [...emails]
}

export function recipientsFor(
  kind: PpcNotificationKind,
  ppcEmails: string[],
  assigneeEmail: string | null | undefined,
): string[] {
  const clean = (values: Array<string | null | undefined>) => {
    const emails = new Set<string>()
    for (const value of values) {
      const email = cleanEmail(value)
      if (email) emails.add(email.toLowerCase())
    }
    return [...emails]
  }
  const assignee = clean([assigneeEmail])
  const ppc = clean(ppcEmails)
  if (kind === 'task_released') return assignee.length ? assignee : ppc
  return ppc
}

export function cleanRecipientEmail(value: unknown): string | null {
  return cleanEmail(value)
}
