import { Loader2 } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ConfirmOptions } from '@/context/ConfirmContext'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { useModalBackHandler } from '@/hooks/useModalBackHandler'
import { t } from '@/i18n'

interface ConfirmSheetProps extends ConfirmOptions {
  onConfirm: () => void
  onCancel: () => void
}

/** Bottom sheet on phones, centered dialog on wider screens. Rendered by ConfirmProvider. */
export function ConfirmSheet({
  title,
  description,
  confirmLabel,
  cancelLabel = t('やめる'),
  tone = 'default',
  extraAction,
  onConfirm,
  onCancel
}: ConfirmSheetProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const descriptionId = useId()
  const [extraState, setExtraState] = useState<'idle' | 'running' | 'done'>('idle')
  const [extraError, setExtraError] = useState('')

  const runExtraAction = async () => {
    if (!extraAction || extraState === 'running') return
    setExtraState('running')
    setExtraError('')
    try {
      await extraAction.run()
      setExtraState('done')
    } catch (err) {
      setExtraState('idle')
      setExtraError(
        err instanceof Error ? err.message : t('できませんでした。もう一度お試しください。')
      )
    }
  }

  useFocusTrap(dialogRef, true)
  useModalBackHandler(true, 'confirm', onCancel)

  // Start on the safe choice so a stray Enter never proceeds
  useEffect(() => {
    cancelRef.current?.focus()
  }, [])

  // Capture phase + stopPropagation: Escape cancels only this sheet, not the modal below
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onCancel()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [onCancel])

  return createPortal(
    // biome-ignore lint/a11y/noStaticElementInteractions: Backdrop dismiss; Escape key is handled on window
    // biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop dismiss; Escape key is handled on window
    <div
      className="fixed inset-0 z-[75] flex items-end justify-center bg-[var(--kagero-text)]/60 sm:items-center sm:p-4"
      onClick={onCancel}
    >
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Stops click propagation to backdrop */}
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        onClick={(e) => e.stopPropagation()}
        className="vault-panel w-full space-y-5 rounded-t-3xl px-5 pt-6 safe-bottom sm:max-w-sm sm:rounded-3xl sm:pb-5"
      >
        <div className="space-y-2">
          <h2
            id={titleId}
            className="kagero-title-sm text-xl leading-snug text-[var(--kagero-text)]"
          >
            {title}
          </h2>
          {description && (
            <p id={descriptionId} className="text-sm leading-relaxed text-[var(--kagero-muted)]">
              {description}
            </p>
          )}
        </div>
        {extraAction && (
          <div className="space-y-2">
            <button
              type="button"
              disabled={extraState === 'running'}
              onClick={() => void runExtraAction()}
              className="kagero-btn-ghost w-full"
            >
              {extraState === 'running' && <Loader2 className="h-4 w-4 animate-spin" />}
              {extraState === 'done' ? extraAction.doneLabel : extraAction.label}
            </button>
            {extraError && (
              <p role="alert" className="text-sm text-[var(--kagero-warn)]">
                {extraError}
              </p>
            )}
          </div>
        )}
        <div className="kagero-actions">
          <button ref={cancelRef} type="button" onClick={onCancel} className="kagero-btn-ghost">
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={extraState === 'running'}
            onClick={onConfirm}
            className={tone === 'caution' ? 'kagero-btn-danger' : 'kagero-btn-primary'}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
