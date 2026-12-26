import { Loader2 } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { t } from '@/i18n'
import { PasswordInput } from './PasswordInput'

/** 照合失敗時に MasterPasswordRecallStep が失敗回数を加算するための専用エラー */
export class RecallMismatchError extends Error {
  constructor() {
    super('RECALL_MISMATCH')
    this.name = 'RecallMismatchError'
  }
}

interface MasterPasswordRecallStepProps {
  inputId: string
  heading?: string
  description: string
  submitLabel: string
  submittingLabel?: string
  restartLabel: string
  restartHint?: string
  mismatchMessage: string
  onVerifyAndCommit: (input: string) => Promise<void>
  onRestart: () => void
  onBack?: () => void
  compact?: boolean
}

/**
 * 新しく決めたマスターパスワードを「見ずに入力」し、実際に鍵が開くかで照合する共通ステップ。
 * 平文の比較は行わず、onVerifyAndCommit 側で unlockVaultWithPassword を実行して検証する。
 */
export function MasterPasswordRecallStep({
  inputId,
  heading = t('マスターパスワードを思い出す'),
  description,
  submitLabel,
  submittingLabel = t('確かめています…'),
  restartLabel,
  restartHint = t('思い出せない場合は、今回決めた分を捨てて、決め直せます。'),
  mismatchMessage,
  onVerifyAndCommit,
  onRestart,
  onBack,
  compact = false
}: MasterPasswordRecallStepProps) {
  const [verifyInput, setVerifyInput] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [verifyError, setVerifyError] = useState('')
  const [verifyFailures, setVerifyFailures] = useState(0)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!verifyInput || verifying) return
    setVerifying(true)
    setVerifyError('')
    try {
      await onVerifyAndCommit(verifyInput)
      setVerifyInput('')
    } catch (err) {
      if (err instanceof RecallMismatchError) {
        setVerifyFailures((n) => n + 1)
        setVerifyError(mismatchMessage)
      } else {
        setVerifyError(err instanceof Error ? err.message : t('保存できませんでした。'))
      }
    } finally {
      setVerifying(false)
    }
  }

  return (
    <div className={compact ? 'space-y-4' : 'space-y-6'}>
      <div className="space-y-2">
        {onBack && (
          <button type="button" onClick={onBack} className="kagero-hit kagero-link text-sm">
            {t('戻る')}
          </button>
        )}
        <h2
          className={
            compact
              ? 'text-base font-semibold tracking-tight text-[var(--kagero-text)]'
              : 'kagero-title-sm text-xl leading-snug text-[var(--kagero-text)]'
          }
        >
          {heading}
        </h2>
        <p
          className={
            compact
              ? 'text-sm leading-relaxed text-[var(--kagero-muted)]'
              : 'text-sm leading-relaxed text-[var(--kagero-muted)]'
          }
        >
          {description}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label className="block text-sm font-medium text-[var(--kagero-muted)]" htmlFor={inputId}>
            {t('マスターパスワード')}
          </label>
          <PasswordInput
            id={inputId}
            label={t('マスターパスワード')}
            value={verifyInput}
            onChange={(next) => {
              setVerifyInput(next)
              setVerifyError('')
            }}
            required
          />
        </div>

        {verifyError && (
          <p role="alert" className="text-sm text-[var(--kagero-warn)]">
            {verifyError}
          </p>
        )}

        <button
          type="submit"
          disabled={!verifyInput || verifying}
          className="kagero-btn-primary w-full"
        >
          {verifying ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {submittingLabel}
            </>
          ) : (
            submitLabel
          )}
        </button>

        {verifyFailures > 0 && (
          <div className="space-y-2 border-t border-[var(--kagero-border)] pt-4 text-center">
            <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">{restartHint}</p>
            <button type="button" onClick={onRestart} className="kagero-btn-ghost">
              {restartLabel}
            </button>
          </div>
        )}
      </form>
    </div>
  )
}
