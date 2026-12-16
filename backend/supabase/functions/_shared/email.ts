import nodemailer from 'npm:nodemailer@7'

export interface EmailMessage {
  to: string
  subject: string
  text: string
}

export type ChannelResult = 'sent' | 'skipped' | 'failed'

// Sends through the company Gmail SMTP (app password). Configured via
// function secrets: SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM.
export async function sendEmail(msg: EmailMessage): Promise<ChannelResult> {
  const host = Deno.env.get('SMTP_HOST')
  const user = Deno.env.get('SMTP_USER')
  const pass = Deno.env.get('SMTP_PASS')
  if (!host || !user || !pass) return 'skipped'

  const port = Number(Deno.env.get('SMTP_PORT') ?? 465)
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  })

  try {
    await transporter.sendMail({
      from: Deno.env.get('SMTP_FROM') ?? user,
      to: msg.to,
      subject: msg.subject,
      text: msg.text,
    })
    return 'sent'
  } catch (err) {
    console.error('email send failed', err)
    return 'failed'
  }
}
