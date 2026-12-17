const CHANNEL_STYLES: Record<string, string> = {
  delivered: 'bg-emerald-100 text-emerald-800',
  sent: 'bg-emerald-100 text-emerald-800',
  skipped: 'bg-stone-100 text-stone-600',
  failed: 'bg-red-100 text-red-700',
}

const CHANNEL_LABELS: Record<string, string> = {
  in_app: 'In-app',
  email: 'Email',
  whatsapp: 'WhatsApp',
}

export function ChannelBadges({ dispatch }: { dispatch: Record<string, string> }) {
  const entries = [
    ['in_app', dispatch.in_app ?? 'delivered'],
    ['email', dispatch.email],
    ['whatsapp', dispatch.whatsapp],
  ].filter(([, value]) => !!value) as [string, string][]

  return (
    <span className="flex flex-wrap gap-1">
      {entries.map(([channel, value]) => (
        <span
          key={channel}
          title={`${CHANNEL_LABELS[channel] ?? channel}: ${value}`}
          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${CHANNEL_STYLES[value] ?? 'bg-stone-100 text-stone-600'}`}
        >
          {CHANNEL_LABELS[channel] ?? channel} · {value}
        </span>
      ))}
    </span>
  )
}
