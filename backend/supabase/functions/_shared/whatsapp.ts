import type { ChannelResult } from './email.ts'

// Pluggable WhatsApp adapter. Ships disabled: no provider key, no sends.
// Set WHATSAPP_PROVIDER (e.g. 'meta', 'twilio') plus its credentials to enable.
export async function sendWhatsApp(_to: string, _text: string): Promise<ChannelResult> {
  const provider = Deno.env.get('WHATSAPP_PROVIDER')
  if (!provider) return 'skipped'
  // Provider integrations land here once a key is supplied.
  return 'skipped'
}
