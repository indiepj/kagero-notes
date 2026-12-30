import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { useModalBackHandler } from '@/hooks/useModalBackHandler'
import { t } from '@/i18n'

interface MasterPasswordGuideModalProps {
  onClose: () => void
  onStartGenerate: () => void
}

export function MasterPasswordGuideModal({
  onClose,
  onStartGenerate
}: MasterPasswordGuideModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  useFocusTrap(dialogRef, true)
  useModalBackHandler(true, 'master-password-guide', onClose)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [onClose])

  const steps = [
    t('「ランダムな単語で作る」を押す'),
    t('出てきた6語を、変えずに紙に書き写す'),
    t('最初は紙を見て入力する（使ううちに覚えます）')
  ]

  return createPortal(
    // biome-ignore lint/a11y/noStaticElementInteractions: Backdrop dismiss; Escape key is handled globally on window
    // biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop dismiss; Escape key is handled globally on window
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-[var(--kagero-text)]/60 sm:items-center sm:p-4"
      onClick={onClose}
    >
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Stops click propagation to backdrop */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('マスターパスワードの作り方')}
        onClick={(e) => e.stopPropagation()}
        className="vault-backdrop relative flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-[var(--kagero-border)] safe-bottom sm:max-w-md sm:rounded-3xl sm:border"
      >
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-5 text-sm leading-relaxed text-[var(--kagero-text)] sm:p-6">
          <h2 className="kagero-title-sm text-xl leading-snug">
            {t('マスターパスワードの作り方')}
          </h2>
          <p>
            {t(
              '自分で考えたマスターパスワードは、予測されやすくなります。Kageroがランダムに引く6語を使ってください。'
            )}
          </p>
          <ol className="space-y-2">
            {steps.map((step, i) => (
              <li key={step} className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--kagero-accent)]/15 text-xs font-semibold text-[var(--kagero-accent)]">
                  {i + 1}
                </span>
                <span className="min-w-0 font-semibold">{step}</span>
              </li>
            ))}
          </ol>
          <div className="space-y-1">
            <h3 className="font-semibold">{t('避けたいもの')}</h3>
            <p className="text-[var(--kagero-muted)]">
              {t(
                '自分で考えた文、歌詞、名前、誕生日、語呂合わせ。「a」を「@」に変えても、強度はほとんど上がりません。'
              )}
            </p>
          </div>
          <div className="kagero-actions pt-1">
            <button type="button" onClick={onClose} className="kagero-btn-ghost">
              {t('閉じる')}
            </button>
            <button type="button" onClick={onStartGenerate} className="kagero-btn-primary">
              {t('ランダムな単語で作る')}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
