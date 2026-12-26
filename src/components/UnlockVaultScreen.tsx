import { Loader2 } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { Wordmark } from '@/components/Wordmark'
import { useToast } from '@/context/ToastContext'
import { useVault } from '@/context/VaultContext'
import { VaultStaleError } from '@/context/vaultErrors'
import { useInactivityTimer } from '@/hooks/useInactivityTimer'
import { t } from '@/i18n'
import { CryptoError, unlockVaultWithPassword, type VaultDocument } from '@/lib/crypto'
import { isAcceptedPassword, usePasswordStrength } from '@/lib/passwordStrength'
import { cn } from '@/lib/utils'
import { LanguageLink } from './LanguageSwitch'
import { MasterPasswordCreatorField } from './MasterPasswordCreatorField'
import { MasterPasswordRecallStep, RecallMismatchError } from './MasterPasswordRecallStep'
import { PasswordInput } from './PasswordInput'
import { ResetDevicePanel } from './ResetDevicePanel'
import { recoveryKeyInputHint } from './recoveryKit'

const RECOVERY_SESSION_TIMEOUT_MS = 5 * 60 * 1000 // 5 minutes

export function UnlockVaultScreen() {
  const {
    unlockWithPassword,
    verifyRecoveryKeyForReset,
    prepareRecoveryReset,
    commitRecoveryReset,
    resetLocalDeviceData
  } = useVault()
  const { showSuccess, showError, showWarning } = useToast()

  const [mode, setMode] = useState<'password' | 'recovery' | 'reset'>('password')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Recovery mode state (3 steps: key -> new-password -> verify)
  const [recoveryStep, setRecoveryStep] = useState<'key' | 'new-password' | 'verify'>('key')
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('')
  const [recoverySession, setRecoverySession] = useState<{
    vault: VaultDocument
    extractableKey: CryptoKey
  } | null>(null)
  const [newPassword, setNewPassword] = useState('')
  const [newPwWrittenDown, setNewPwWrittenDown] = useState(false)
  const [pendingRecovery, setPendingRecovery] = useState<{
    nextVault: VaultDocument
    sessionKey: CryptoKey
  } | null>(null)

  const newStrength = usePasswordStrength(
    mode === 'recovery' && recoveryStep === 'new-password' ? newPassword : ''
  )
  const isNewPasswordValid = isAcceptedPassword(newPassword, newStrength)

  const exitRecoveryMode = () => {
    setError('')
    setRecoveryKeyInput('')
    setRecoverySession(null)
    setNewPassword('')
    setNewPwWrittenDown(false)
    setPendingRecovery(null)
    setRecoveryStep('key')
    setMode('password')
  }

  // UnlockVaultScreen does not render PrivacyOverlay, so keep overlayTimeoutMs equal to lockTimeoutMs
  // to avoid silently pausing activity detection after 30s.
  useInactivityTimer({
    enabled: recoverySession !== null,
    overlayTimeoutMs: RECOVERY_SESSION_TIMEOUT_MS,
    lockTimeoutMs: RECOVERY_SESSION_TIMEOUT_MS,
    onLock: () => {
      exitRecoveryMode()
      showWarning(
        t('時間がたったので、最初に戻りました'),
        t('もう一度、緊急用リカバリーキーを入力してください。')
      )
    }
  })

  const handlePasswordUnlock = async (e: FormEvent) => {
    e.preventDefault()
    if (!password || loading) return

    setLoading(true)
    setError('')
    const pw = password

    try {
      await unlockWithPassword(pw)
      setPassword('')
    } catch (err) {
      if (err instanceof CryptoError && err.code === 'DECRYPTION_FAILED') {
        // No limit on tries: a count kept on the device can be erased there, so it would only
        // hold up the owner. Guessing is made slow by Argon2id
        setError(t('マスターパスワードが違います。'))
      } else {
        const msg =
          err instanceof Error ? err.message : t('開けませんでした。もう一度お試しください。')
        setError(msg)
      }
    } finally {
      setLoading(false)
    }
  }

  const handleVerifyRecoveryKey = async (e: FormEvent) => {
    e.preventDefault()
    if (!recoveryKeyInput.trim() || loading) return

    setLoading(true)
    setError('')
    const rk = recoveryKeyInput

    try {
      const verified = await verifyRecoveryKeyForReset(rk)
      setRecoverySession(verified)
      setRecoveryKeyInput('')
      setRecoveryStep('new-password')
    } catch (err) {
      if (err instanceof CryptoError) {
        if (err.code === 'CHECKSUM_MISMATCH') {
          setError(t('緊急用リカバリーキーに打ち間違いがあります。紙と見比べてください。'))
        } else if (err.code === 'INVALID_RECOVERY_KEY') {
          setError(
            t('緊急用リカバリーキーの形ではありません。最初の「KG1」から全部入力してください。')
          )
        } else {
          setError(
            t(
              'この緊急用リカバリーキーでは開けません。古いキーか、別のデータのキーかもしれません。'
            )
          )
        }
      } else {
        const msg =
          err instanceof Error ? err.message : t('マスターパスワードを決め直せませんでした。')
        setError(msg)
        showError(t('うまくいきませんでした'), msg)
      }
    } finally {
      setLoading(false)
    }
  }

  const handlePrepareRecoveryPassword = async (e: FormEvent) => {
    e.preventDefault()
    if (!recoverySession || !isNewPasswordValid || !newPwWrittenDown || loading) return

    setLoading(true)
    setError('')
    const npw = newPassword

    try {
      const prepared = await prepareRecoveryReset(
        recoverySession.vault,
        recoverySession.extractableKey,
        npw
      )
      setPendingRecovery(prepared)
      // 平文の新しいマスターパスワードはここで捨てる。照合は Step 03 で鍵を開けて行う
      setNewPassword('')
      setNewPwWrittenDown(false)
      setRecoveryStep('verify')
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t('準備できませんでした。もう一度お試しください。')
      setError(msg)
      showError(t('うまくいきませんでした'), msg)
    } finally {
      setLoading(false)
    }
  }

  const handleVerifyAndCommitRecovery = async (input: string) => {
    if (!pendingRecovery) return
    try {
      await unlockVaultWithPassword(pendingRecovery.nextVault, input)
    } catch {
      throw new RecallMismatchError()
    }
    try {
      const { nextVault, sessionKey } = pendingRecovery
      await commitRecoveryReset(nextVault, sessionKey)
      setPendingRecovery(null)
      setRecoverySession(null)
      showSuccess(
        t('マスターパスワードを決め直しました'),
        t('次からは、新しいマスターパスワードで開いてください。')
      )
    } catch (err) {
      if (err instanceof VaultStaleError) {
        exitRecoveryMode()
        showError(t('途中でデータが変わりました'), err.message)
        return
      }
      const msg =
        err instanceof Error ? err.message : t('マスターパスワードを決め直せませんでした。')
      showError(t('うまくいきませんでした'), msg)
      throw err
    }
  }

  const restartRecoveryPassword = () => {
    setPendingRecovery(null)
    setNewPassword('')
    setNewPwWrittenDown(false)
    setError('')
    setRecoveryStep('new-password')
  }

  const handleResetLocalDevice = async () => {
    await resetLocalDeviceData()
    showSuccess(t('この端末のデータを初期化しました'), t('新しく初期設定を行ってください。'))
  }

  if (mode === 'reset') {
    return (
      <div className="vault-backdrop relative min-h-dvh overflow-x-clip safe-top safe-bottom flex flex-col items-center px-4">
        <header className="w-full max-w-lg px-1 pt-10 pb-5 sm:pt-16">
          <h1>
            <Wordmark place="full" className="w-[70%] max-w-[270px]" />
          </h1>
        </header>

        <div className="relative z-10 w-full max-w-lg space-y-4 pb-8">
          <div className="flex items-center justify-between px-1">
            <p className="text-sm font-semibold">{t('初期化')}</p>
          </div>

          <div className="kagero-section space-y-6 p-6 sm:p-8">
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  setError('')
                  setRecoveryStep('key')
                  setMode('recovery')
                }}
                className="kagero-hit kagero-link text-sm"
              >
                {t('前の画面に戻る')}
              </button>
              <h2 className="kagero-title-sm text-xl leading-snug text-[var(--kagero-text)]">
                {t('端末のデータをすべて消す')}
              </h2>
              <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
                {t(
                  'マスターパスワードも緊急用リカバリーキーもないときは、この端末のデータをすべて消して、最初からやり直せます。'
                )}
              </p>
            </div>

            <ResetDevicePanel inputId="unlock-reset-confirm" onReset={handleResetLocalDevice} />
          </div>
        </div>
      </div>
    )
  }

  if (mode === 'recovery') {
    return (
      <div className="vault-backdrop relative min-h-dvh overflow-x-clip safe-top safe-bottom flex flex-col items-center px-4">
        <header className="w-full max-w-lg px-1 pt-10 pb-5 sm:pt-16">
          <h1>
            <Wordmark place="full" className="w-[70%] max-w-[270px]" />
          </h1>
        </header>

        <div className="relative z-10 w-full max-w-lg space-y-4 pb-8">
          <div className="flex items-center justify-between px-1">
            <p className="text-sm font-semibold">{t('忘れたとき')}</p>
            <div className="flex items-center gap-1.5 rounded-lg border border-[var(--kagero-border)] bg-[var(--kagero-surface)]/60 px-3 py-1 text-xs tabular-nums text-[var(--kagero-muted)]">
              <span>Step</span>
              <span
                className={
                  recoveryStep === 'key' ? 'font-semibold text-[var(--kagero-accent)]' : undefined
                }
              >
                01
              </span>
              <span className="opacity-60">/</span>
              <span
                className={
                  recoveryStep === 'new-password'
                    ? 'font-semibold text-[var(--kagero-accent)]'
                    : undefined
                }
              >
                02
              </span>
              <span className="opacity-60">/</span>
              <span
                className={
                  recoveryStep === 'verify'
                    ? 'font-semibold text-[var(--kagero-accent)]'
                    : undefined
                }
              >
                03
              </span>
            </div>
          </div>

          <div className="kagero-section p-6 sm:p-8">
            {recoveryStep === 'key' ? (
              <div className="space-y-6">
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={exitRecoveryMode}
                    className="kagero-hit kagero-link text-sm"
                  >
                    {t('マスターパスワード入力に戻る')}
                  </button>
                  <h2 className="kagero-title-sm text-xl leading-snug text-[var(--kagero-text)]">
                    {t('緊急用リカバリーキーを入力')}
                  </h2>
                  <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
                    {t(
                      '紙に控えた緊急用リカバリーキーを入力してください。合っていれば、新しいマスターパスワードを決められます。'
                    )}
                  </p>
                </div>

                <form onSubmit={handleVerifyRecoveryKey} className="space-y-4">
                  <div className="space-y-1.5">
                    <label
                      className="block text-sm font-medium text-[var(--kagero-muted)]"
                      htmlFor="recover-rk"
                    >
                      {t('緊急用リカバリーキー')}
                    </label>
                    <textarea
                      id="recover-rk"
                      rows={3}
                      value={recoveryKeyInput}
                      onChange={(e) => {
                        setRecoveryKeyInput(e.target.value)
                        setError('')
                      }}
                      placeholder="KG1-XXXX-XXXX-..."
                      autoComplete="off"
                      autoCapitalize="off"
                      autoCorrect="off"
                      spellCheck={false}
                      required
                      className="vault-input w-full px-3.5 py-2.5 font-mono text-base"
                    />
                    <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
                      {recoveryKeyInputHint()}
                    </p>
                  </div>

                  {error && (
                    <p
                      role="alert"
                      className="kagero-notice-caution px-3 py-2 text-sm leading-relaxed text-[var(--kagero-warn)]"
                    >
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={!recoveryKeyInput.trim() || loading}
                    className="kagero-btn-primary w-full text-balance"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {t('確かめています…')}
                      </>
                    ) : (
                      t('次へ：新しいマスターパスワードを決める')
                    )}
                  </button>
                </form>

                <div className="border-t border-[var(--kagero-border)] pt-4 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setError('')
                      setRecoveryKeyInput('')
                      setMode('reset')
                    }}
                    className="kagero-hit kagero-link text-sm"
                  >
                    {t('緊急用リカバリーキーもないとき（この端末のデータを初期化）')}
                  </button>
                </div>
              </div>
            ) : recoveryStep === 'new-password' ? (
              <div className="space-y-6">
                <div className="space-y-2">
                  <h2 className="kagero-title-sm text-xl leading-snug text-[var(--kagero-text)]">
                    {t('新しいマスターパスワードを決める')}
                  </h2>
                  <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
                    {t(
                      'これからKageroを開くたびに入力する新しいパスワードです。これまでのメモはそのまま開けます。'
                    )}
                  </p>
                </div>

                <form onSubmit={handlePrepareRecoveryPassword} className="space-y-4">
                  <MasterPasswordCreatorField
                    id="recover-pw"
                    label={t('新しいマスターパスワード')}
                    value={newPassword}
                    onChange={setNewPassword}
                    writtenDown={newPwWrittenDown}
                    onWrittenDownChange={setNewPwWrittenDown}
                    strength={newStrength}
                    isPasswordValid={isNewPasswordValid}
                  />

                  {error && (
                    <p role="alert" className="text-sm text-[var(--kagero-warn)]">
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={!isNewPasswordValid || !newPwWrittenDown || loading}
                    className="kagero-btn-primary w-full"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {t('準備しています…')}
                      </>
                    ) : (
                      t('次へ')
                    )}
                  </button>
                </form>

                <div className="border-t border-[var(--kagero-border)] pt-4 text-center">
                  <button
                    type="button"
                    onClick={exitRecoveryMode}
                    className="kagero-hit kagero-link text-sm"
                  >
                    {t('マスターパスワード入力に戻る')}
                  </button>
                </div>
              </div>
            ) : (
              <MasterPasswordRecallStep
                inputId="recover-verify"
                description={t(
                  'Step 02で決めた新しいマスターパスワードを、画面を見ずに入力してください。思い出せないときは、控えた紙を見てもかまいません。'
                )}
                submitLabel={t('変更して開く')}
                submittingLabel={t('確かめています…')}
                restartLabel={t('新しいマスターパスワードを決め直す')}
                mismatchMessage={t('Step 02で決めた新しいマスターパスワードと一致しません。')}
                onVerifyAndCommit={handleVerifyAndCommitRecovery}
                onRestart={restartRecoveryPassword}
              />
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="vault-backdrop safe-top safe-bottom flex min-h-dvh flex-col">
      {/* Kept high on the screen, so the phone keyboard never covers the button */}
      <main className="mx-auto w-full max-w-md px-6 pt-14 sm:pt-28">
        <h1 className="mb-7">
          <Wordmark place="full" className="w-[70%] max-w-[270px]" />
        </h1>

        <form onSubmit={handlePasswordUnlock}>
          <label htmlFor="unlock-pw" className="text-base font-semibold">
            {t('マスターパスワード')}
          </label>
          <div className="mt-1.5">
            <PasswordInput
              id="unlock-pw"
              label={t('マスターパスワード')}
              value={password}
              onChange={setPassword}
              autoFocus
              disabled={loading}
              aria-invalid={Boolean(error)}
              className={cn(
                'h-14 pr-14 disabled:opacity-60',
                error && 'border-[var(--kagero-warn)] outline-1 outline-[var(--kagero-warn)]'
              )}
            />
          </div>

          {error && (
            <p
              role="alert"
              className="mt-2.5 text-sm leading-relaxed font-semibold text-[var(--kagero-warn)]"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={!password || loading}
            className="kagero-btn-primary kagero-btn-large mt-3 w-full"
          >
            {loading && <Loader2 className="h-5 w-5 animate-spin" />}
            {loading ? t('開いています…') : t('開く')}
          </button>
        </form>
      </main>

      <footer className="mx-auto mt-auto w-full max-w-md px-6 pt-8 pb-2 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => {
            setError('')
            setMode('recovery')
          }}
          className="kagero-link min-h-12 text-sm"
        >
          {t('マスターパスワードを忘れたとき')}
        </button>
        <LanguageLink className="min-h-12 shrink-0" />
      </footer>
    </div>
  )
}
