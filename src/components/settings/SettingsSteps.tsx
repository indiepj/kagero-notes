import { X } from 'lucide-react'
import { type ReactNode, useEffect, useRef } from 'react'
import { useConfirm } from '@/context/ConfirmContext'
import { useModalBackHandler } from '@/hooks/useModalBackHandler'
import { t } from '@/i18n'
import { IconButton } from '../IconButton'
import { StepIndicator } from '../StepIndicator'

interface SettingsStepsProps {
  label: string
  step: number
  total: number
  /** One step back, or out to the settings from the first */
  onBack: () => void
  onLeave: () => void
  children: ReactNode
}

/** Takes over the whole settings window for something done in steps, as the first setup does */
export function SettingsSteps({
  label,
  step,
  total,
  onBack,
  onLeave,
  children
}: SettingsStepsProps) {
  const confirm = useConfirm()

  const leave = async () => {
    const ok =
      step === 1 ||
      (await confirm({
        title: t('途中でやめますか'),
        description: t(
          '何も変わらず、今のマスターパスワードのままです。今回書き写した紙は捨ててください。'
        ),
        confirmLabel: t('途中でやめる'),
        cancelLabel: t('続ける')
      }))
    if (ok) onLeave()
  }
  const leaveRef = useRef(leave)
  leaveRef.current = leave

  useModalBackHandler(true, 'settings-steps', onBack)

  // The guide, the random words and the question above handle Escape first
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      void leaveRef.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <>
      {/* On a phone the number goes under the name: side by side, they do not fit in English */}
      <header className="flex shrink-0 items-start justify-between gap-3 px-5 pt-2 pb-3 sm:items-center sm:px-6 sm:pb-1">
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5 pt-3 sm:flex-row sm:items-center sm:justify-between sm:pt-0">
          <p className="text-balance text-sm font-semibold [word-break:auto-phrase]">{label}</p>
          <StepIndicator step={step} total={total} />
        </div>
        <IconButton
          icon={X}
          label={t('途中でやめる')}
          onClick={() => void leave()}
          className="-mr-3"
        />
      </header>
      <div
        data-step-scroller
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1 pb-5 sm:px-6 sm:pb-6"
      >
        <div className="kagero-section p-5 sm:p-8">{children}</div>
      </div>
    </>
  )
}
