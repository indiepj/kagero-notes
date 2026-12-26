import { Loader2, RotateCcwKey } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { useToast } from '@/context/ToastContext'
import { useVault } from '@/context/VaultContext'
import { RekeyCloudError } from '@/context/vaultErrors'
import { t } from '@/i18n'
import { type CreatedVault, unlockVaultWithPassword } from '@/lib/crypto'
import { isAcceptedPassword, usePasswordStrength } from '@/lib/passwordStrength'
import { MasterPasswordCreatorField } from '../MasterPasswordCreatorField'
import { MasterPasswordRecallStep, RecallMismatchError } from '../MasterPasswordRecallStep'
import { PasswordInput } from '../PasswordInput'
import { RecoveryKeyBlocks } from '../RecoveryKeyBlocks'
import { SettingsHeading } from './SettingsHeading'

/** A new key, password and recovery key at once. Nothing changes until the last step */
export function RekeySettings() {
  const { prepareRekey, commitRekey } = useVault()
  const { showSuccess, showWarning } = useToast()

  const [started, setStarted] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [passwordWrittenDown, setPasswordWrittenDown] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState<CreatedVault | null>(null)
  const [keyWrittenDown, setKeyWrittenDown] = useState(false)
  const [recalling, setRecalling] = useState(false)

  const strength = usePasswordStrength(pending ? '' : newPassword)
  const isValid = isAcceptedPassword(newPassword, strength)
  const ready = Boolean(currentPassword) && isValid && passwordWrittenDown && !preparing

  const startOver = () => {
    setStarted(false)
    setPending(null)
    setKeyWrittenDown(false)
    setRecalling(false)
    setCurrentPassword('')
    setNewPassword('')
    setPasswordWrittenDown(false)
    setError('')
  }

  const handlePrepare = async (e: FormEvent) => {
    e.preventDefault()
    if (!ready) return
    setPreparing(true)
    setError('')
    try {
      const next = await prepareRekey(currentPassword, newPassword)
      startOver()
      setPending(next)
    } catch {
      setError(t('今のマスターパスワードが違います。'))
    } finally {
      setPreparing(false)
    }
  }

  const handleCommit = async (input: string) => {
    if (!pending) return
    try {
      await unlockVaultWithPassword(pending.vault, input)
    } catch {
      throw new RecallMismatchError()
    }
    try {
      const count = await commitRekey(pending)
      startOver()
      showSuccess(
        t('鍵を作り直しました'),
        t(
          '{0}件のメモを、新しい鍵で暗号化し直しました。前のパスワードとリカバリーキーは、以前のバックアップを開くときだけ使います。',
          count
        )
      )
    } catch (err) {
      if (!(err instanceof RekeyCloudError)) throw err
      // The key is already the new one: doing it again would not help
      startOver()
      showWarning(t('Google Driveの入れ替えが終わっていません'), err.message)
    }
  }

  return (
    <section className="kagero-section space-y-4 p-4">
      <SettingsHeading icon={RotateCcwKey} title={t('鍵ごと作り直す')} tone="care">
        <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
          {t(
            'マスターパスワードやリカバリーキーを、人に知られたおそれがあるときに使います。新しい鍵ですべてのメモを暗号化し直すので、これから書く内容は、前のパスワードやキーでは読めません。'
          )}
        </p>
      </SettingsHeading>
      {!pending && !started ? (
        <button
          type="button"
          onClick={() => setStarted(true)}
          className="kagero-btn-ghost kagero-action"
        >
          {t('準備を始める')}
        </button>
      ) : !pending ? (
        <form onSubmit={handlePrepare} className="space-y-4">
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--kagero-muted)]">
            <li>
              {t(
                'すでに人の手に渡ったデータと、以前に保存したバックアップは、前のパスワードで開けるままです。メモに書いてあるパスワードは、それぞれのサービスで変えてください。'
              )}
            </li>
            <li>
              {t(
                'ほかの端末では、作り直したあとで「Google Driveのデータに切り替える」を選んでください。同期していない内容は消えるので、先に同期しておいてください。'
              )}
            </li>
          </ul>
          <div className="space-y-1">
            <label htmlFor="rekey-cur-pw" className="block text-sm text-[var(--kagero-muted)]">
              {t('今のマスターパスワード')}
            </label>
            <PasswordInput
              id="rekey-cur-pw"
              label={t('今のマスターパスワード')}
              value={currentPassword}
              onChange={setCurrentPassword}
              required
            />
          </div>
          <MasterPasswordCreatorField
            id="rekey-new-pw"
            label={t('新しいマスターパスワード')}
            value={newPassword}
            onChange={setNewPassword}
            writtenDown={passwordWrittenDown}
            onWrittenDownChange={setPasswordWrittenDown}
            strength={strength}
            isPasswordValid={isValid}
          />
          {error && (
            <p role="alert" className="text-sm text-[var(--kagero-warn)]">
              {error}
            </p>
          )}
          <div className="kagero-actions kagero-actions-card">
            <button
              type="button"
              onClick={startOver}
              disabled={preparing}
              className="kagero-btn-ghost"
            >
              {t('やめる')}
            </button>
            <button type="submit" disabled={!ready} className="kagero-btn-primary">
              {preparing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t('準備しています…')}
                </>
              ) : (
                t('次へ')
              )}
            </button>
          </div>
        </form>
      ) : !recalling ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (keyWrittenDown) setRecalling(true)
          }}
          className="space-y-3"
        >
          <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
            {t('緊急用リカバリーキーも新しくなります。紙に書き写してください。')}
          </p>
          <RecoveryKeyBlocks recoveryKey={pending.recoveryKey} />
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--kagero-border)] bg-[var(--kagero-bg)]/50 p-3.5 text-sm text-[var(--kagero-text)]">
            <input
              type="checkbox"
              checked={keyWrittenDown}
              onChange={(e) => setKeyWrittenDown(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--kagero-accent)]"
            />
            <span>{t('緊急用リカバリーキーを紙に書き写しました')}</span>
          </label>
          <div className="kagero-actions kagero-actions-card">
            <button type="button" onClick={startOver} className="kagero-btn-ghost">
              {t('やめる')}
            </button>
            <button type="submit" disabled={!keyWrittenDown} className="kagero-btn-primary">
              {t('次へ')}
            </button>
          </div>
        </form>
      ) : (
        <MasterPasswordRecallStep
          compact
          inputId="rekey-verify-pw"
          description={t(
            '先ほど決めた新しいマスターパスワードを、画面を見ずに入力してください。思い出せないときは、控えた紙を見てもかまいません。'
          )}
          submitLabel={t('鍵を作り直す')}
          submittingLabel={t('作り直しています…')}
          restartLabel={t('最初からやり直す')}
          restartHint={t(
            '思い出せない場合は、最初からやり直せます。今回書き写したリカバリーキーは捨ててください。'
          )}
          mismatchMessage={t('先ほど決めた新しいマスターパスワードと一致しません。')}
          onVerifyAndCommit={handleCommit}
          onBack={() => setRecalling(false)}
          onRestart={startOver}
        />
      )}
    </section>
  )
}
