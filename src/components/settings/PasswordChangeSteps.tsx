import { useState } from 'react'
import { useToast } from '@/context/ToastContext'
import { useVault } from '@/context/VaultContext'
import { VaultStaleError } from '@/context/vaultErrors'
import type { VerifiedVault } from '@/context/vaultTypes'
import { t } from '@/i18n'
import { unlockVaultWithPassword, type VaultDocument } from '@/lib/crypto'
import { MasterPasswordRecallStep, RecallMismatchError } from '../MasterPasswordRecallStep'
import { CurrentPasswordStep } from './CurrentPasswordStep'
import { EMPTY_DRAFT, NewPasswordStep } from './NewPasswordStep'
import { SettingsSteps } from './SettingsSteps'

/** Changes the master password. The new one must be typed from memory before it takes effect */
export function PasswordChangeSteps({ onLeave }: { onLeave: () => void }) {
  const { prepareNewPassword, commitPasswordChange } = useVault()
  const { showSuccess, showError } = useToast()

  const [verified, setVerified] = useState<VerifiedVault | null>(null)
  const [pending, setPending] = useState<{
    nextVault: VaultDocument
    sessionKey: CryptoKey
  } | null>(null)
  const [draft, setDraft] = useState(EMPTY_DRAFT)
  const [notice, setNotice] = useState('')

  const step = pending ? 3 : verified ? 2 : 1
  const back = () => {
    if (pending) setPending(null)
    else if (verified) setVerified(null)
    else onLeave()
  }

  const handleRecalled = async (input: string) => {
    if (!pending) return
    try {
      await unlockVaultWithPassword(pending.nextVault, input)
    } catch {
      throw new RecallMismatchError()
    }
    try {
      await commitPasswordChange(pending.nextVault, pending.sessionKey)
    } catch (err) {
      if (err instanceof VaultStaleError) {
        setNotice(err.message)
        setPending(null)
        setVerified(null)
        return
      }
      const message =
        err instanceof Error ? err.message : t('マスターパスワードを変更できませんでした。')
      showError(t('変更できませんでした'), message)
      throw err
    }
    showSuccess(
      t('マスターパスワードを変更しました'),
      t('メモはそのまま使えます。次に開くときから、新しいマスターパスワードを使ってください。')
    )
    onLeave()
  }

  return (
    <SettingsSteps
      label={t('マスターパスワードを変える')}
      step={step}
      total={3}
      onBack={back}
      onLeave={onLeave}
    >
      {!verified ? (
        <CurrentPasswordStep
          inputId="safety-cur-pw"
          notice={notice}
          onVerified={(next) => {
            setNotice('')
            setVerified(next)
          }}
          onBack={back}
        />
      ) : !pending ? (
        <NewPasswordStep
          inputId="safety-new-pw"
          draft={draft}
          onDraftChange={setDraft}
          onChosen={async (password) =>
            setPending(await prepareNewPassword(verified.vault, verified.extractableKey, password))
          }
          onBack={back}
        />
      ) : (
        <MasterPasswordRecallStep
          step={3}
          inputId="safety-verify-pw"
          description={t(
            'Step 02で決めた新しいマスターパスワードを、画面を見ずに入力してください。思い出せないときは、書き写した紙を見てもかまいません。'
          )}
          submitLabel={t('変更する')}
          restartLabel={t('新しいマスターパスワードを決め直す')}
          mismatchMessage={t('Step 02で決めた新しいマスターパスワードと一致しません。')}
          onVerifyAndCommit={handleRecalled}
          onRestart={() => {
            setDraft(EMPTY_DRAFT)
            back()
          }}
          onBack={back}
        />
      )}
    </SettingsSteps>
  )
}
