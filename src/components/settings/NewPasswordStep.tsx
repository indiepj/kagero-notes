import { Loader2 } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { t } from '@/i18n'
import { isAcceptedPassword, usePasswordStrength } from '@/lib/passwordStrength'
import { MasterPasswordCreatorField } from '../MasterPasswordCreatorField'
import { StepHeading } from '../StepHeading'

interface NewPasswordStepProps {
  inputId: string
  /** Makes what the next step needs. The password itself is gone once this step closes */
  onChosen: (password: string) => Promise<void>
  onBack: () => void
}

export function NewPasswordStep({ inputId, onChosen, onBack }: NewPasswordStepProps) {
  const [password, setPassword] = useState('')
  const [writtenDown, setWrittenDown] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const [error, setError] = useState('')

  const strength = usePasswordStrength(password)
  const isValid = isAcceptedPassword(password, strength)
  const ready = isValid && writtenDown && !preparing

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!ready) return
    setPreparing(true)
    setError('')
    try {
      await onChosen(password)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('準備できませんでした。もう一度お試しください。')
      )
    } finally {
      setPreparing(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <StepHeading step={2} title={t('新しいマスターパスワードを決める')} onBack={onBack} />
        <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
          {t(
            'これからKageroを開くたびに入力する新しいパスワードです。これまでのメモはそのまま開けます。'
          )}
        </p>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <MasterPasswordCreatorField
          id={inputId}
          label={t('新しいマスターパスワード')}
          value={password}
          onChange={setPassword}
          writtenDown={writtenDown}
          onWrittenDownChange={setWrittenDown}
          strength={strength}
          isPasswordValid={isValid}
        />
        {error && (
          <p role="alert" className="text-sm text-[var(--kagero-warn)]">
            {error}
          </p>
        )}
        <button type="submit" disabled={!ready} className="kagero-btn-primary w-full">
          {preparing ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {t('準備しています…')}
            </>
          ) : (
            t('次へ')
          )}
        </button>
      </form>
    </div>
  )
}
