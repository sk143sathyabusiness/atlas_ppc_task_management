import { useNavigate } from 'react-router-dom'
import { useProfile } from '../hooks/useProfile'
import { supabase } from '../lib/supabase'
import { ppcAssetUrl } from '../lib/ppcVisual'
import { Icon } from './icons'

export function PendingApproval() {
  const { data: profile } = useProfile()
  const navigate = useNavigate()
  const suspended = profile?.status === 'suspended'

  return (
    <div className="grid min-h-[100dvh] place-items-center bg-paper px-4">
      <div className="animate-pop relative w-full max-w-md overflow-hidden rounded-3xl border border-stone-200 bg-white text-center shadow-lift">
        <div
          className={`relative overflow-hidden px-6 pb-5 pt-8 ${
            suspended
              ? 'bg-gradient-to-br from-rose-50 via-white to-white'
              : 'bg-gradient-to-br from-brand-50 via-white to-white'
          }`}
        >
          <div className="bg-dots pointer-events-none absolute inset-0 opacity-40" aria-hidden="true" />
          <span className="relative mx-auto grid h-28 w-28 place-items-center rounded-2xl border border-stone-100 bg-white shadow-sm">
            <img
              src={ppcAssetUrl(suspended ? 'error' : 'reminder')}
              alt=""
              width={96}
              height={96}
              className="h-24 w-24 object-contain"
            />
          </span>
        </div>
        <div className="px-8 pb-8">
          <span
            className={`chip mx-auto ${suspended ? 'bg-rose-100 text-rose-700' : 'bg-brand-100 text-brand-800'}`}
          >
            <Icon name={suspended ? 'lock' : 'clock'} size={12} />
            {suspended ? 'Access paused' : 'Pending review'}
          </span>
          <h1 className="mt-3 text-xl font-semibold tracking-tight text-stone-900">
            {suspended ? 'Account suspended' : 'Waiting for approval'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-stone-600">
            {suspended
              ? 'Your access was suspended. Contact your administrator.'
              : `Your account (${profile?.email ?? '…'}) was created and is waiting for an administrator to approve it and assign your role.`}
          </p>
          <button
            type="button"
            onClick={async () => {
              await supabase.auth.signOut()
              navigate('/login')
            }}
            className="btn btn-ghost mt-6"
          >
            <Icon name="logout" size={15} /> Sign out
          </button>
        </div>
      </div>
    </div>
  )
}
