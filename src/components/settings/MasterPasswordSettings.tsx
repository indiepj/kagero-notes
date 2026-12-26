import { KeyRound, Loader2 } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { useToast } from '@/context/ToastContext'
import { useVault } from '@/context/VaultContext'
import { VaultStaleError } from '@/context/vaultErrors'
import { t } from '@/i18n'
import { unlockVaultWithPassword, type VaultDocument } from '@/lib/crypto'
import { isAcceptedPassword, usePasswordStrength } from '@/lib/passwordStrength'
import { MasterPasswordCreatorField } from '../MasterPasswordCreatorField'
import { MasterPasswordRecallStep, RecallMismatchError } from '../MasterPasswordRecallStep'
import { PasswordInput } from '../PasswordInput'
import { SettingsHeading } from './SettingsHeading'

/** Changes the master password. The new one must be typed from memory before it takes effect */
export function MasterPasswordSettings() {
  const { preparePasswordChange, commitPasswordChange } = useVault()
  const { showSuccess, showError } = useToast()

  const [curPw, setCurPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [newPwWrittenDown, setNewPwWrittenDown] = useState(false)
  const [pendingPwChange, setPendingPwChange] = useState<{
    nextVault: VaultDocument
    sessionKey: CryptoKey
  } | null>(null)
  const [changingPw, setChangingPw] = useState(false)
  const [changePwError, setChangePwError] = useState('')

  const newPwStrength = usePasswordStrength(pendingPwChange ? '' : newPw)
  const isNewPwValid = isAcceptedPassword(newPw, newPwStrength)

  const handlePreparePasswordChange = async (e: FormEvent) => {
    e.preventDefault()
    if (!curPw || !isNewPwValid || !newPwWrittenDown || changingPw) return
    setChangingPw(true)
    setChangePwError('')
    const oldP = curPw
    const nextP = newPw
    try {
      const prepared = await preparePasswordChange(oldP, nextP)
      setPendingPwChange(prepared)
      // 平文パスワードはここで破棄し、次のステップで鍵を開けられるかを照合する
      setCurPw('')
      setNewPw('')
      setNewPwWrittenDown(false)
    } catch {
      setChangePwError(t('今のマスターパスワードが違います。'))
    } finally {
      setChangingPw(false)
    }
  }

  const handleVerifyAndCommitPasswordChange = async (input: string) => {
    if (!pendingPwChange) return
    try {
      await unlockVaultWithPassword(pendingPwChange.nextVault, input)
    } catch {
      throw new RecallMismatchError()
    }
    try {
      const { nextVault, sessionKey } = pendingPwChange
      await commitPasswordChange(nextVault, sessionKey)
      setPendingPwChange(null)
      showSuccess(
        t('マスターパスワードを変更しました'),
        t('メモはそのまま使えます。次に開くときから、新しいほうを使ってください。')
      )
    } catch (err) {
      if (err instanceof VaultStaleError) {
        setPendingPwChange(null)
        setChangePwError(err.message)
        showError(t('途中でデータが変わりました'), err.message)
        return
      }
      const msg =
        err instanceof Error ? err.message : t('マスターパスワードを変更できませんでした。')
      showError(t('変更できませんでした'), msg)
      throw err
    }
  }

  return (
    <section className="kagero-section space-y-4 p-4">
      <SettingsHeading icon={KeyRound} title={t('マスターパスワードを変える')}>
        <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
          {t(
            '変えても、メモはそのまま使えます。以前に保存したバックアップは、そのときのマスターパスワードで開きます。人に知られたおそれがあるときは、下の「鍵ごと作り直す」を使ってください。'
          )}
        </p>
      </SettingsHeading>
      {!pendingPwChange ? (
        <form onSubmit={handlePreparePasswordChange} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="safety-cur-pw" className="block text-sm text-[var(--kagero-muted)]">
              {t('今のマスターパスワード')}
            </label>
            <PasswordInput
              id="safety-cur-pw"
              label={t('今のマスターパスワード')}
              value={curPw}
              onChange={setCurPw}
              required
            />
          </div>
          <MasterPasswordCreatorField
            id="safety-new-pw"
            label={t('新しいマスターパスワード')}
            value={newPw}
            onChange={setNewPw}
            writtenDown={newPwWrittenDown}
            onWrittenDownChange={setNewPwWrittenDown}
            strength={newPwStrength}
            isPasswordValid={isNewPwValid}
          />
          {changePwError && (
            <p role="alert" className="text-sm text-[var(--kagero-warn)]">
              {changePwError}
            </p>
          )}
          <button
            type="submit"
            disabled={!curPw || !isNewPwValid || !newPwWrittenDown || changingPw}
            className="kagero-btn-primary kagero-action"
          >
            {changingPw ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t('準備しています…')}
              </>
            ) : (
              t('次へ')
            )}
          </button>
        </form>
      ) : (
        <MasterPasswordRecallStep
          compact
          inputId="safety-verify-pw"
          description={t(
            '先ほど決めた新しいマスターパスワードを、画面を見ずに入力してください。思い出せないときは、控えた紙を見てもかまいません。'
          )}
          submitLabel={t('変更する')}
          submittingLabel={t('確かめています…')}
          restartLabel={t('新しいマスターパスワードを決め直す')}
          mismatchMessage={t('先ほど決めた新しいマスターパスワードと一致しません。')}
          onVerifyAndCommit={handleVerifyAndCommitPasswordChange}
          onRestart={() => {
            setPendingPwChange(null)
            setCurPw('')
            setNewPw('')
            setNewPwWrittenDown(false)
            setChangePwError('')
          }}
        />
      )}
    </section>
  )
}
