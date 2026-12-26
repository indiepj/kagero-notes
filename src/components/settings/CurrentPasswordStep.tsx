import { Loader2 } from 'lucide-react'
import { type FormEvent, type ReactNode, useState } from 'react'
import { useVault } from '@/context/VaultContext'
import type { VerifiedVault } from '@/context/vaultTypes'
import { t } from '@/i18n'
import { CryptoError } from '@/lib/crypto'
import { PasswordInput } from '../PasswordInput'
import { StepHeading } from '../StepHeading'

interface CurrentPasswordStepProps {
  inputId: string
  /** Why the person is here again, if a later step sent them back */
  notice?: string
  onVerified: (verified: VerifiedVault) => void
  onBack: () => void
  children?: ReactNode
}

/** Comes first, so that a wrong password is not found out after a new one was written down */
export function CurrentPasswordStep({
  inputId,
  notice = '',
  onVerified,
  onBack,
  children
}: CurrentPasswordStepProps) {
  const { verifyCurrentPassword } = useVault()
  const [password, setPassword] = useState('')
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState(notice)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!password || checking) return
    setChecking(true)
    setError('')
    try {
      onVerified(await verifyCurrentPassword(password))
    } catch (err) {
      setError(
        err instanceof CryptoError && err.code === 'DECRYPTION_FAILED'
          ? t('今のマスターパスワードが違います。')
          : err instanceof Error
            ? err.message
            : t('できませんでした。もう一度お試しください。')
      )
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <StepHeading
          step={1}
          title={t('今のマスターパスワードを入力')}
          backLabel={t('設定に戻る')}
          onBack={onBack}
        />
        <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
          {t('最後のステップを終えるまで、何も変わりません。')}
        </p>
      </div>
      {children}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor={inputId} className="block text-sm font-medium text-[var(--kagero-muted)]">
            {t('今のマスターパスワード')}
          </label>
          <PasswordInput
            id={inputId}
            label={t('今のマスターパスワード')}
            value={password}
            onChange={(next) => {
              setPassword(next)
              setError('')
            }}
            required
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-[var(--kagero-warn)]">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={!password || checking}
          className="kagero-btn-primary w-full"
        >
          {checking ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {t('確かめています…')}
            </>
          ) : (
            t('次へ')
          )}
        </button>
      </form>
    </div>
  )
}
