import { createContext, type ReactNode, useCallback, useContext, useRef, useState } from 'react'
import { ConfirmSheet } from '@/components/ConfirmSheet'

export interface ConfirmOptions {
  title: string
  description?: string
  /** Label of the button that proceeds (e.g. 「破棄する」) */
  confirmLabel: string
  cancelLabel?: string
  /** 'caution' styles the proceed button for destructive or irreversible actions */
  tone?: 'default' | 'caution'
  /** A safer step offered before proceeding (e.g. saving a backup). Runs without closing the sheet. */
  extraAction?: { label: string; doneLabel: string; run: () => Promise<void> }
}

type Confirm = (options: ConfirmOptions) => Promise<boolean>

const ConfirmContext = createContext<Confirm | null>(null)

/**
 * In-app replacement for window.confirm: a sheet that follows the app's look,
 * closes on back / Escape / backdrop, and resolves to true only on the proceed button.
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<ConfirmOptions | null>(null)
  const resolveRef = useRef<((ok: boolean) => void) | null>(null)

  const settle = useCallback((ok: boolean) => {
    resolveRef.current?.(ok)
    resolveRef.current = null
    setRequest(null)
  }, [])

  const confirm = useCallback<Confirm>((options) => {
    // A new request supersedes one still open (e.g. back pressed twice): the old one is declined
    resolveRef.current?.(false)
    setRequest(options)
    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve
    })
  }, [])

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {request && (
        <ConfirmSheet {...request} onConfirm={() => settle(true)} onCancel={() => settle(false)} />
      )}
    </ConfirmContext.Provider>
  )
}

export function useConfirm(): Confirm {
  const ctx = useContext(ConfirmContext)
  if (!ctx) {
    throw new Error('useConfirm must be used within ConfirmProvider')
  }
  return ctx
}
