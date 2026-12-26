import { type FormEvent, useState } from 'react'
import { useToast } from '@/context/ToastContext'
import { useVault } from '@/context/VaultContext'
import { RekeyCloudError } from '@/context/vaultErrors'
import { t } from '@/i18n'
import { type CreatedVault, unlockVaultWithPassword } from '@/lib/crypto'
import { MasterPasswordRecallStep, RecallMismatchError } from '../MasterPasswordRecallStep'
import { RecoveryKeyBlocks } from '../RecoveryKeyBlocks'
import { StepHeading } from '../StepHeading'
import { CurrentPasswordStep } from './CurrentPasswordStep'
import { EMPTY_DRAFT, NewPasswordStep } from './NewPasswordStep'
import { SettingsSteps } from './SettingsSteps'

/** A new key, password and recovery key at once. Nothing changes until the last step */
export function RekeySteps({ onLeave }: { onLeave: () => void }) {
  const { prepareNewVault, rewrapPendingVaultPassword, commitRekey } = useVault()
  const { showSuccess, showWarning } = useToast()

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)
  const [pending, setPending] = useState<CreatedVault | null>(null)
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  /** The password that pending was made with */
  const [preparedWith, setPreparedWith] = useState('')
  const [keyWrittenDown, setKeyWrittenDown] = useState(false)

  const back = () => {
    if (step === 4) setStep(3)
    else if (step === 3) setStep(2)
    else if (step === 2) setStep(1)
    else onLeave()
  }

  // Once shown, the recovery key stays the same: it may be on paper already
  const handleChosen = async (password: string) => {
    if (pending && password === preparedWith) {
      setStep(3)
      return
    }
    setPending(
      pending
        ? {
            ...pending,
            ...(await rewrapPendingVaultPassword(pending.vault, pending.recoveryKey, password))
          }
        : await prepareNewVault(password)
    )
    setPreparedWith(password)
    setStep(3)
  }

  const handleKeyWritten = (e: FormEvent) => {
    e.preventDefault()
    if (keyWrittenDown) setStep(4)
  }

  const handleRecalled = async (input: string) => {
    if (!pending) return
    try {
      await unlockVaultWithPassword(pending.vault, input)
    } catch {
      throw new RecallMismatchError()
    }
    try {
      const count = await commitRekey(pending)
      showSuccess(
        t('マスターパスワードと緊急用リカバリーキーを作り直しました'),
        t(
          '{0}件のメモを、新しい暗号鍵で暗号化し直しました。前のマスターパスワードと前の緊急用リカバリーキーは、以前のバックアップを開くときだけ使います。',
          count
        )
      )
    } catch (err) {
      if (!(err instanceof RekeyCloudError)) throw err
      // The key is already the new one: doing it again would not help
      showWarning(t('Google Driveの入れ替えが終わっていません'), err.message)
    }
    onLeave()
  }

  return (
    <SettingsSteps
      label={t('緊急用リカバリーキーと一緒に作り直す')}
      step={step}
      total={4}
      onBack={back}
      onLeave={onLeave}
    >
      {step === 1 ? (
        <CurrentPasswordStep inputId="rekey-cur-pw" onVerified={() => setStep(2)} onBack={back}>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--kagero-muted)]">
            <li>
              {t(
                'すでに人の手に渡ったデータと、以前のバックアップは、前のマスターパスワードや前の緊急用リカバリーキーで開けるままです。メモに書いてあるパスワードは、それぞれのサービスで変えてください。'
              )}
            </li>
            <li>
              {t(
                'ほかの端末では、作り直したあとで「Google Driveのデータに切り替える」を選んでください。同期していない内容は消えるので、先に同期しておいてください。'
              )}
            </li>
          </ul>
        </CurrentPasswordStep>
      ) : step === 2 || !pending ? (
        <NewPasswordStep
          inputId="rekey-new-pw"
          draft={draft}
          onDraftChange={setDraft}
          onChosen={handleChosen}
          onBack={back}
        />
      ) : step === 3 ? (
        <div className="space-y-6">
          <div className="space-y-2">
            <StepHeading step={3} title={t('新しい緊急用リカバリーキーを保管')} onBack={back} />
            <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
              {t('緊急用リカバリーキーも新しくなります。紙に書き写してください。')}
            </p>
          </div>
          <RecoveryKeyBlocks recoveryKey={pending.recoveryKey} />
          <form onSubmit={handleKeyWritten} className="space-y-4">
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--kagero-border)] bg-[var(--kagero-bg)]/50 p-3.5 text-sm text-[var(--kagero-text)]">
              <input
                type="checkbox"
                checked={keyWrittenDown}
                onChange={(e) => setKeyWrittenDown(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--kagero-accent)]"
              />
              <span>{t('緊急用リカバリーキーを紙に書き写しました')}</span>
            </label>
            <button type="submit" disabled={!keyWrittenDown} className="kagero-btn-primary w-full">
              {t('次へ')}
            </button>
          </form>
        </div>
      ) : (
        <MasterPasswordRecallStep
          step={4}
          inputId="rekey-verify-pw"
          description={t(
            'Step 02で決めた新しいマスターパスワードを、画面を見ずに入力してください。思い出せないときは、書き写した紙を見てもかまいません。'
          )}
          submitLabel={t('両方を作り直す')}
          submittingLabel={t('作り直しています…')}
          restartLabel={t('新しいマスターパスワードを決め直す')}
          restartHint={t(
            '思い出せない場合は、マスターパスワードだけを決め直せます。緊急用リカバリーキーは、書き写したものをそのまま使えます。前のマスターパスワードを書き写した紙は捨ててください。'
          )}
          mismatchMessage={t('Step 02で決めた新しいマスターパスワードと一致しません。')}
          onVerifyAndCommit={handleRecalled}
          onRestart={() => {
            setDraft(EMPTY_DRAFT)
            setPreparedWith('')
            setStep(2)
          }}
          onBack={back}
        />
      )}
    </SettingsSteps>
  )
}
