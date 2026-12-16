import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { ppcAssetUrl } from '../lib/ppcVisual'
import type { PpcState } from './PpcFeedback'

interface Toast {
  id: number
  title: string
  body?: string
  state?: PpcState
}

const ToastContext = createContext<{ push: (t: Omit<Toast, 'id'>) => void } | null>(null)

let nextId = 1

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const push = useCallback((t: Omit<Toast, 'id'>) => {
    const id = nextId++
    setToasts((prev) => [...prev, { ...t, id }])
    setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), 6000)
  }, [])

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-80 flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex items-start gap-3 rounded-lg border border-stone-200 bg-white p-4 shadow-lg"
          >
            {t.state && (
              <img src={ppcAssetUrl(t.state)} alt="" width={40} height={30} className="h-[30px] w-10 shrink-0 object-contain" />
            )}
            <div className="min-w-0">
              <p className="text-sm font-medium text-stone-900">{t.title}</p>
              {t.body && <p className="mt-0.5 text-sm text-stone-600">{t.body}</p>}
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside ToastProvider')
  return ctx
}
