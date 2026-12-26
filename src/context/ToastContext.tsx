import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import { IconButton } from '@/components/IconButton'
import { t } from '@/i18n'

type ToastVariant = 'success' | 'error' | 'warning' | 'info'

interface ToastItem {
  id: string
  variant: ToastVariant
  title: string
  description?: string
}

interface ToastContextValue {
  showToast: (
    variant: ToastVariant,
    title: string,
    description?: string,
    durationMs?: number
  ) => void
  showSuccess: (title: string, description?: string) => void
  showError: (title: string, description?: string) => void
  showWarning: (title: string, description?: string) => void
  showInfo: (title: string, description?: string) => void
  clearToasts: () => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

/** Older toasts beyond this are dropped so the stack never buries the screen */
const MAX_TOASTS = 3

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  // Mirror of `toasts` so removals can clear their timers outside a state updater
  const toastsRef = useRef<ToastItem[]>([])
  const timersRef = useRef<Map<string, number>>(new Map())

  const commit = useCallback((next: ToastItem[]) => {
    toastsRef.current = next
    setToasts(next)
  }, [])

  const clearTimer = useCallback((id: string) => {
    const timer = timersRef.current.get(id)
    if (timer !== undefined) {
      window.clearTimeout(timer)
      timersRef.current.delete(id)
    }
  }, [])

  const dismiss = useCallback(
    (id: string) => {
      clearTimer(id)
      commit(toastsRef.current.filter((t) => t.id !== id))
    },
    [clearTimer, commit]
  )

  const clearToasts = useCallback(() => {
    for (const timer of timersRef.current.values()) {
      window.clearTimeout(timer)
    }
    timersRef.current.clear()
    commit([])
  }, [commit])

  useEffect(() => {
    return () => {
      for (const timer of timersRef.current.values()) {
        window.clearTimeout(timer)
      }
      timersRef.current.clear()
    }
  }, [])

  const showToast = useCallback(
    (variant: ToastVariant, title: string, description?: string, durationMs = 3500) => {
      const id = crypto.randomUUID()
      const isSame = (t: ToastItem) =>
        t.variant === variant && t.title === title && t.description === description
      // An identical toast is replaced (its timer restarts) rather than stacked again
      const kept = toastsRef.current.filter((t) => {
        if (!isSame(t)) return true
        clearTimer(t.id)
        return false
      })
      const next = [...kept, { id, variant, title, description }]
      for (const dropped of next.slice(0, Math.max(0, next.length - MAX_TOASTS))) {
        clearTimer(dropped.id)
      }
      commit(next.slice(-MAX_TOASTS))
      if (durationMs > 0) {
        const timer = window.setTimeout(() => dismiss(id), durationMs)
        timersRef.current.set(id, timer)
      }
    },
    [clearTimer, commit, dismiss]
  )

  const value = useMemo<ToastContextValue>(
    () => ({
      showToast,
      showSuccess: (title, desc) => showToast('success', title, desc, 2800),
      showError: (title, desc) => showToast('error', title, desc, 5000),
      showWarning: (title, desc) => showToast('warning', title, desc, 5000),
      showInfo: (title, desc) => showToast('info', title, desc, 3200),
      clearToasts
    }),
    [clearToasts, showToast]
  )

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Just above the bar at the bottom of every screen, so the title and text stay visible */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+6.25rem)] z-[70] mx-auto flex w-[calc(100vw-1.25rem)] max-w-md flex-col gap-2 lg:inset-x-auto lg:right-16 lg:mx-0"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className="kagero-toast pointer-events-auto flex items-start gap-3 px-4 py-3"
          >
            {toast.variant === 'success' && <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />}
            {toast.variant === 'error' && (
              <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--kagero-key)]" />
            )}
            {toast.variant === 'warning' && (
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--kagero-key)]" />
            )}
            {toast.variant === 'info' && <Info className="mt-0.5 h-5 w-5 shrink-0" />}

            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-tight">{toast.title}</p>
              {toast.description && (
                <p className="mt-1 break-words text-sm leading-relaxed">{toast.description}</p>
              )}
            </div>

            <IconButton
              icon={X}
              label={t('通知を閉じる')}
              onClick={() => dismiss(toast.id)}
              className="-my-3.5 -mr-3"
            />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider')
  }
  return ctx
}
