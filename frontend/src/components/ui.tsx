import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icon, type IconName } from './icons'

/* ------------------------------------------------------------ Avatar */

const AVATAR_TONES = [
  'bg-stone-900 text-white',
  'bg-brand-600 text-white',
  'bg-violet-600 text-white',
  'bg-sky-600 text-white',
  'bg-emerald-600 text-white',
  'bg-rose-600 text-white',
]

function toneFor(seed: string): string {
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 997
  return AVATAR_TONES[h % AVATAR_TONES.length]
}

export function Avatar({
  initials,
  seed,
  size = 'md',
  ring = false,
}: {
  initials: string
  seed?: string
  size?: 'xs' | 'sm' | 'md' | 'lg'
  ring?: boolean
}) {
  const sizes = {
    xs: 'h-6 w-6 text-[10px]',
    sm: 'h-8 w-8 text-[11px]',
    md: 'h-10 w-10 text-xs',
    lg: 'h-14 w-14 text-base',
  }
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full font-semibold tracking-wide ${sizes[size]} ${toneFor(seed ?? initials)} ${
        ring ? 'ring-2 ring-white' : ''
      }`}
    >
      {initials}
    </span>
  )
}

/* --------------------------------------------------------- PageHeader */

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  icon,
}: {
  eyebrow?: string
  title: string
  description?: string
  actions?: ReactNode
  icon?: IconName
}) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        {icon && (
          <span className="mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-stone-200 bg-white text-stone-700 shadow-sm">
            <Icon name={icon} size={19} />
          </span>
        )}
        <div className="min-w-0">
          {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
          <h1 className="text-2xl font-semibold tracking-tight text-stone-900">{title}</h1>
          {description && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-stone-500">{description}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

/* ------------------------------------------------------------ Section */

export function Section({
  title,
  description,
  action,
  children,
  className = '',
}: {
  title?: string
  description?: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={className}>
      {(title || action) && (
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            {title && <h2 className="text-sm font-semibold tracking-tight text-stone-900">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-stone-500">{description}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

/* ---------------------------------------------------------- StatTile */

export function StatTile({
  label,
  value,
  hint,
  icon,
  tone = 'neutral',
  to,
  delay = 0,
  art,
}: {
  label: string
  value: number | string
  hint?: string
  icon?: IconName
  tone?: 'neutral' | 'brand' | 'sky' | 'rose' | 'emerald' | 'violet'
  to?: string
  delay?: number
  /** Animated SVG artwork shown instead of the icon box. */
  art?: string
}) {
  const tones = {
    neutral: { icon: 'bg-stone-100 text-stone-600', value: 'text-stone-900', bar: 'bg-stone-300' },
    brand: { icon: 'bg-brand-100 text-brand-700', value: 'text-stone-900', bar: 'bg-brand-500' },
    sky: { icon: 'bg-sky-100 text-sky-700', value: 'text-stone-900', bar: 'bg-sky-500' },
    rose: { icon: 'bg-rose-100 text-rose-700', value: 'text-rose-700', bar: 'bg-rose-500' },
    emerald: { icon: 'bg-emerald-100 text-emerald-700', value: 'text-stone-900', bar: 'bg-emerald-500' },
    violet: { icon: 'bg-violet-100 text-violet-700', value: 'text-stone-900', bar: 'bg-violet-500' },
  }[tone]

  const body = (
    <>
      <div className="flex items-start justify-between gap-1.5">
        <p className="min-w-0 text-[11px] font-medium uppercase leading-tight tracking-wide text-stone-500 sm:text-xs">{label}</p>
        {art ? (
          <img src={art} alt="" width={72} height={54} className="h-10 w-auto shrink-0 sm:h-12" />
        ) : (
          icon && (
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${tones.icon}`}>
              <Icon name={icon} size={15} />
            </span>
          )
        )}
      </div>
      <p className={`mt-1.5 text-2xl font-semibold tabular-nums tracking-tight sm:mt-2 sm:text-3xl ${tones.value}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-stone-500">{hint}</p>}
    </>
  )

  const className = `card card-lift animate-rise block p-3.5 sm:p-4 ${delay ? `delay-${delay}` : ''}`

  return to ? (
    <Link to={to} className={className}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  )
}

/* --------------------------------------------------------- EmptyState */

export function EmptyState({
  icon = 'inbox',
  title,
  description,
  action,
  art,
}: {
  icon?: IconName
  title: string
  description?: string
  action?: ReactNode
  art?: string
}) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      {art ? (
        <img src={art} alt="" width={140} height={112} className="mb-3 h-28 w-auto" />
      ) : (
        <span className="mb-3 grid h-12 w-12 place-items-center rounded-2xl border border-stone-200 bg-stone-50 text-stone-400">
          <Icon name={icon} size={22} />
        </span>
      )}
      <p className="text-sm font-semibold text-stone-800">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm leading-relaxed text-stone-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

/* ------------------------------------------------------------ Progress */

export function ProgressBar({
  value,
  tone = 'brand',
  size = 'md',
  showLabel = false,
}: {
  value: number
  tone?: 'brand' | 'emerald' | 'rose' | 'sky' | 'stone'
  size?: 'sm' | 'md'
  showLabel?: boolean
}) {
  const pct = Math.max(0, Math.min(100, value))
  const colors = {
    brand: 'bg-brand-500',
    emerald: 'bg-emerald-500',
    rose: 'bg-rose-500',
    sky: 'bg-sky-500',
    stone: 'bg-stone-400',
  }[tone]
  return (
    <div className="flex items-center gap-2">
      <div className={`w-full overflow-hidden rounded-full bg-stone-200/80 ${size === 'sm' ? 'h-1.5' : 'h-2'}`}>
        <div
          className={`h-full rounded-full transition-[width] duration-700 ease-out ${colors}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {showLabel && <span className="shrink-0 text-xs font-medium tabular-nums text-stone-600">{Math.round(pct)}%</span>}
    </div>
  )
}

/* -------------------------------------------------------------- Badge */

const BADGE_TONES = {
  neutral: 'bg-stone-100 text-stone-700',
  brand: 'bg-brand-100 text-brand-800',
  emerald: 'bg-emerald-100 text-emerald-800',
  sky: 'bg-sky-100 text-sky-800',
  rose: 'bg-rose-100 text-rose-700',
  violet: 'bg-violet-100 text-violet-800',
  amber: 'bg-amber-100 text-amber-800',
} as const

export function Badge({
  children,
  tone = 'neutral',
  dot = false,
}: {
  children: ReactNode
  tone?: keyof typeof BADGE_TONES
  dot?: boolean
}) {
  return (
    <span className={`chip ${BADGE_TONES[tone]}`}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />}
      {children}
    </span>
  )
}

/* --------------------------------------------------------------- Tabs */

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  size = 'md',
}: {
  tabs: { id: T; label: string; count?: number }[]
  value: T
  onChange: (id: T) => void
  size?: 'sm' | 'md'
}) {
  return (
    <div
      role="tablist"
      className="scroll-thin flex gap-1 overflow-x-auto rounded-xl border border-stone-200 bg-white p-1 shadow-sm"
    >
      {tabs.map((t) => {
        const active = t.id === value
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(t.id)}
            className={`flex shrink-0 items-center gap-1.5 rounded-lg font-medium transition ${
              size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm'
            } ${active ? 'bg-stone-900 text-white shadow-sm' : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'}`}
          >
            {t.label}
            {typeof t.count === 'number' && (
              <span
                className={`rounded-full px-1.5 py-px text-[10px] font-semibold tabular-nums ${
                  active ? 'bg-white/20 text-white' : 'bg-stone-100 text-stone-600'
                }`}
              >
                {t.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------- KeyValueRow */

export function KeyValue({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-stone-400">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-stone-900">{children}</dd>
    </div>
  )
}

/* ------------------------------------------------------ LoadingBlock */

export function LoadingBlock({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2" aria-busy="true" aria-live="polite">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="skeleton h-14 rounded-xl" />
      ))}
    </div>
  )
}
