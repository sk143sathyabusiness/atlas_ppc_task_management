import nodemailer from 'npm:nodemailer@7'

export interface EmailMessage {
  to: string
  subject: string
  text: string
}

export type ChannelResult = 'sent' | 'skipped' | 'failed'

function env(name: string): string {
  return (Deno.env.get(name) ?? '').trim()
}

export interface SmtpConfig {
  host: string
  port: number
  secure: boolean
  user: string
  pass: string
  from: string
}

// Accepts the function-specific SMTP_* secrets or the GMAIL_ADDRESS /
// GMAIL_APP_PASSWORD pair already used by the Supabase Auth SMTP settings so
// both mail paths work from the same company Gmail credentials.
export function smtpConfig(): SmtpConfig | null {
  const host = env('SMTP_HOST') || 'smtp.gmail.com'
  const user = env('SMTP_USER') || env('GMAIL_ADDRESS')
  const pass = env('SMTP_PASS') || env('GMAIL_APP_PASSWORD')
  if (!host || !user || !pass) return null

  const port = Number(env('SMTP_PORT') || '465')
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null

  return {
    host,
    port,
    secure: port === 465,
    user,
    pass,
    from: env('SMTP_FROM') || env('GMAIL_ADDRESS') || user,
  }
}

// Sends through the company Gmail SMTP (app password).
export async function sendEmail(msg: EmailMessage): Promise<ChannelResult> {
  const config = smtpConfig()
  if (!config) {
    console.warn('email skipped: SMTP credentials are not configured or SMTP_PORT is invalid')
    return 'skipped'
  }

  const to = msg.to.trim()
  if (!to || !to.includes('@')) {
    console.error('email failed: invalid recipient')
    return 'failed'
  }

  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user: config.user, pass: config.pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    tls: { minVersion: 'TLSv1.2' },
  })

  try {
    await transporter.sendMail({
      from: config.from,
      to,
      subject: msg.subject,
      text: msg.text,
    })
    return 'sent'
  } catch (err) {
    const detail = err as { code?: string; response?: string } | null
    console.error('email send failed', { code: detail?.code, response: detail?.response })
    return 'failed'
  } finally {
    transporter.close?.()
  }
}
