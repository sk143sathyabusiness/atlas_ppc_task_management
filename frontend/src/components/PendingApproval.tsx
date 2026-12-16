import { useNavigate } from 'react-router-dom'
import { useProfile } from '../hooks/useProfile'
import { supabase } from '../lib/supabase'
import { ppcAssetUrl } from '../lib/ppcVisual'

export function PendingApproval() {
  const { data: profile } = useProfile()
  const navigate = useNavigate()
  const suspended = profile?.status === 'suspended'

  return (
    <div className="grid min-h-[100dvh] place-items-center bg-stone-50 px-4">
      <div className="w-full max-w-md rounded-lg border border-stone-200 bg-white p-8 text-center shadow-sm">
        <img
          src={ppcAssetUrl(suspended ? 'error' : 'reminder')}
          alt=""
          width={120}
          height={90}
          className="mx-auto h-[90px] w-[120px] object-contain"
        />
        <h1 className="mt-4 text-lg font-semibold tracking-tight text-stone-900">
          {suspended ? 'Account suspended' : 'Waiting for approval'}
        </h1>
        <p className="mt-2 text-sm text-stone-600">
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
          className="mt-6 rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-700 transition hover:bg-stone-100 active:scale-[0.98]"
        >
          Sign out
        </button>
      </div>
    </div>
  )
}
