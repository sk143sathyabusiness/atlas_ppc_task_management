import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { ppcAssetUrl } from '../lib/ppcVisual'
import type { PpcState } from './PpcFeedback'
import { Icon } from './icons'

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

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((x) => x.id !== id))
  }, [])

  return (
    <ToastContext.Provider value={{ push }}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            aria-live="polite"
            className="animate-pop pointer-events-auto flex items-start gap-3 rounded-xl border border-stone-200/60 bg-white p-4 shadow-lift"
          >
            {t.state && (
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-stone-50 ring-1 ring-stone-100">
                <img
                  src={ppcAssetUrl(t.state)}
                  alt=""
                  width={30}
                  height={30}
                  className="h-[30px] w-[30px] object-contain"
                />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-stone-900">{t.title}</p>
              {t.body && <p className="mt-0.5 line-clamp-2 break-words text-xs leading-relaxed text-stone-600">{t.body}</p>}
            </div>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss notification"
              className="-mr-1 -mt-1 shrink-0 rounded-lg p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
            >
              <Icon name="x" size={14} />
            </button>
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
