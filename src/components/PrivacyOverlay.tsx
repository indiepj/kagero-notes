import { useEffect, useRef } from 'react'
import { t } from '@/i18n'
import { announceCovered } from '@/lib/screenCovered'
import { HazyLogo } from './HazyLogo'

interface PrivacyOverlayProps {
  visible: boolean
  /** Whether Kagero locks if nobody comes back: only while the notes are open */
  locks: boolean
  onDismiss: () => void
}

export function PrivacyOverlay({ visible, locks, onDismiss }: PrivacyOverlayProps) {
  const overlayRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!visible) return
    const before = document.activeElement
    announceCovered()
    overlayRef.current?.focus()
    return () => {
      // Back to typing where one was, such as the password on the lock screen
      if (before instanceof HTMLElement && before.isConnected) before.focus()
    }
  }, [visible])

  if (!visible) return null

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('プライバシー保護画面')}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: Full-screen privacy shield must receive focus to dismiss via any key
      tabIndex={0}
      onClick={onDismiss}
      onKeyDown={(e) => {
        // The key only uncovers: it is not typed below, and Escape closes nothing there
        e.stopPropagation()
        if (!e.metaKey && !e.ctrlKey) e.preventDefault()
        onDismiss()
      }}
      className="vault-backdrop safe-top safe-bottom fixed inset-0 z-[90] flex cursor-pointer flex-col overflow-hidden select-none outline-none"
    >
      <div className="flex min-h-0 flex-1 items-center justify-center px-6">
        {/* Opaque from the first frame; the haze only ever plays with the logo, never with the notes */}
        <HazyLogo still="plain" className="h-auto w-[min(82vw,560px,120vh)]" />
      </div>
      <div className="relative mx-auto w-full max-w-md shrink-0 px-6 pb-10 text-center">
        <h2 className="kagero-title-sm text-xl leading-snug text-balance">
          {t('のぞき見を防ぐため、画面を隠しています')}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--kagero-muted)]">
          {t('画面を押すか、キーを押すと戻ります。')}
          {locks && (
            <>
              <br />
              {t('5分間さわらないと自動でロックします。')}
            </>
          )}
        </p>
      </div>
    </div>
  )
}
