import { AlertTriangle, Loader2 } from 'lucide-react'
import { type ChangeEvent, type FormEvent, useState } from 'react'
import { DriveHandoverNotice } from '@/components/DriveHandoverNotice'
import { FeatureList } from '@/components/FeatureList'
import { PrivacyLink } from '@/components/PrivacyLink'
import { Wordmark } from '@/components/Wordmark'
import { useToast } from '@/context/ToastContext'
import { useVault } from '@/context/VaultContext'
import { t } from '@/i18n'
import { parseAndVerifyBackupArchive } from '@/lib/backup'
import { unlockVaultWithPassword, type VaultDocument } from '@/lib/crypto'
import { isAcceptedPassword, usePasswordStrength } from '@/lib/passwordStrength'
import { isUsageCounted } from '@/lib/usage'
import { HomeScreenRequired } from './HomeScreenRequired'
import { requiresHomeScreenInstall } from './homeScreen'
import { LanguageLink } from './LanguageSwitch'
import { MasterPasswordCreatorField } from './MasterPasswordCreatorField'
import { MasterPasswordRecallStep, RecallMismatchError } from './MasterPasswordRecallStep'
import { RecoveryKeyBlocks } from './RecoveryKeyBlocks'

export function SetupVaultFlow() {
  const {
    prepareNewVault,
    rewrapPendingVaultPassword,
    commitNewVault,
    importReplaceBackup,
    connectGoogleDrive
  } = useVault()
  const { showSuccess, showError } = useToast()
  // iPhone / iPad in a browser tab: the vault would be purged by WebKit's 7-day storage cap,
  // so setup is only allowed inside the Home Screen app.
  const [mustInstallFirst] = useState(() =>
    requiresHomeScreenInstall(typeof window === 'undefined' ? undefined : window)
  )

  const [step, setStep] = useState<'welcome' | 'password' | 'recovery' | 'verify'>('welcome')
  const [password, setPassword] = useState('')
  const [passwordWrittenDown, setPasswordWrittenDown] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Step 2 state (held strictly in memory until mandatory confirmation succeeds)
  const [generatedKey, setGeneratedKey] = useState<string>('')
  const [pendingVault, setPendingVault] = useState<VaultDocument | null>(null)
  const [pendingVaultKey, setPendingVaultKey] = useState<CryptoKey | null>(null)
  const [passwordEditedSincePrepare, setPasswordEditedSincePrepare] = useState(false)
  const [recoveryWrittenDown, setRecoveryWrittenDown] = useState(false)

  const strength = usePasswordStrength(password)

  const isPasswordValid = isAcceptedPassword(password, strength)
  const hasPreparedRecoveryKey = Boolean(pendingVault && generatedKey)

  const handleCreateVault = async (e: FormEvent) => {
    e.preventDefault()
    if (!isPasswordValid || !passwordWrittenDown || loading) return

    const pw = password

    // Step 02 から戻ってパスワード未変更なら、作りかけの鍵と緊急用リカバリーキーをそのまま再利用する
    if (pendingVault && pendingVaultKey && generatedKey && !passwordEditedSincePrepare) {
      setError('')
      setStep('recovery')
      return
    }

    setLoading(true)
    setError('')

    try {
      if (pendingVault && generatedKey) {
        // Step 02 から戻ってパスワードを変更した場合：パスワード用スロットだけ巻き直し、緊急用リカバリーキーは維持する
        const updated = await rewrapPendingVaultPassword(pendingVault, generatedKey, pw)
        setPendingVault(updated.vault)
        setPendingVaultKey(updated.vaultKey)
        setPasswordEditedSincePrepare(false)
        setStep('recovery')
      } else {
        const created = await prepareNewVault(pw)
        setGeneratedKey(created.recoveryKey)
        setPendingVault(created.vault)
        setPendingVaultKey(created.vaultKey)
        setPasswordEditedSincePrepare(false)
        setStep('recovery')
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : t('準備できませんでした。もう一度お試しください。')
      setError(msg)
      showError(t('初期設定を終えられませんでした'), msg)
    } finally {
      setLoading(false)
    }
  }

  const handleBackToWelcome = () => {
    setError('')
    setStep('welcome')
  }

  const handleBackToPassword = () => {
    setError('')
    setRecoveryWrittenDown(false)
    setStep('password')
  }

  const handleRestoreFromBackupFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setError('')
    setLoading(true)
    try {
      const text = await file.text()
      const archive = await parseAndVerifyBackupArchive(text)
      await importReplaceBackup(archive)
      showSuccess(
        t('バックアップから戻しました'),
        t(
          '{0}件のメモが入っています。バックアップしたときのマスターパスワードで開いてください。',
          archive.notes.length
        )
      )
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('バックアップから戻せませんでした。')
      setError(msg)
      showError(t('戻せませんでした'), msg)
    } finally {
      setLoading(false)
      e.target.value = ''
    }
  }

  const handleConfirmRecovery = (e: FormEvent) => {
    e.preventDefault()
    if (!pendingVault || !pendingVaultKey || !recoveryWrittenDown) return
    // password と generatedKey は Step 03 の「戻る」操作のためだけに保持し、
    // commitNewVault 成功時に必ず破棄する（決め直すときは password だけを破棄する）。
    // 照合自体は引き続き unlockVaultWithPassword で行い、平文比較はしない。
    setStep('verify')
  }

  const handleBackToRecovery = () => {
    setError('')
    setStep('recovery')
  }

  const handleVerifyAndCommit = async (input: string) => {
    if (!pendingVault || !pendingVaultKey) return
    try {
      // 入力を保存しておいた平文と比べるのではなく、作った鍵をこのパスワードで開けられるかを確かめる
      await unlockVaultWithPassword(pendingVault, input)
    } catch {
      throw new RecallMismatchError()
    }
    try {
      const vaultToCommit = pendingVault
      const keyToActivate = pendingVaultKey
      await commitNewVault(vaultToCommit, keyToActivate)
      setPassword('')
      setPasswordEditedSincePrepare(false)
      setPasswordWrittenDown(false)
      setGeneratedKey('')
      setRecoveryWrittenDown(false)
      setPendingVault(null)
      setPendingVaultKey(null)
      showSuccess(t('初期設定が終わりました'))
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('保存できませんでした。')
      showError(t('初期設定を終えられませんでした'), msg)
      throw err
    }
  }

  // 思い出せない場合は、マスターパスワードだけを決め直す。緊急用リカバリーキーはもう紙に書き写して
  // あるので作り直さず、次の handleCreateVault でパスワード用スロットだけを巻き直す
  const restartPassword = () => {
    setPassword('')
    setPasswordEditedSincePrepare(true)
    setPasswordWrittenDown(false)
    setError('')
    setStep('password')
  }

  return (
    <div className="vault-backdrop relative min-h-dvh overflow-x-clip safe-top safe-bottom flex flex-col items-center px-4">
      <header className="w-full max-w-lg px-1 pt-10 pb-5 sm:pt-16">
        <h1>
          <Wordmark place="full" className="w-[70%] max-w-[270px]" />
        </h1>
        <p className="mt-3 text-center text-sm text-[var(--kagero-muted)]">
          {t('秘密を書くためのメモ帳')}
        </p>
      </header>

      <div className="relative z-10 w-full max-w-lg space-y-4 pb-8">
        {step === 'welcome' && !mustInstallFirst && <DriveHandoverNotice />}
        {step === 'welcome' && <FeatureList />}

        {step !== 'welcome' && (
          <div className="flex items-center justify-between px-1">
            <p className="text-sm font-semibold">{t('初期設定')}</p>
            <div className="flex items-center gap-1.5 rounded-lg border border-[var(--kagero-border)] bg-[var(--kagero-surface)]/60 px-3 py-1 text-xs tabular-nums text-[var(--kagero-muted)]">
              <span className="mr-0.5">Step</span>
              <span
                className={
                  step === 'password' ? 'font-semibold text-[var(--kagero-accent)]' : undefined
                }
              >
                01
              </span>
              <span className="opacity-60">/</span>
              <span
                className={
                  step === 'recovery' ? 'font-semibold text-[var(--kagero-accent)]' : undefined
                }
              >
                02
              </span>
              <span className="opacity-60">/</span>
              <span
                className={
                  step === 'verify' ? 'font-semibold text-[var(--kagero-accent)]' : undefined
                }
              >
                03
              </span>
            </div>
          </div>
        )}

        <div className="kagero-section p-6 sm:p-8">
          {step === 'welcome' && mustInstallFirst ? (
            <HomeScreenRequired />
          ) : step === 'welcome' ? (
            <div className="space-y-5">
              <button
                type="button"
                onClick={() => {
                  setError('')
                  setStep('password')
                }}
                disabled={loading}
                className="kagero-btn-primary w-full"
              >
                {t('新しく始める')}
              </button>

              {error && (
                <p role="alert" className="text-center text-sm text-[var(--kagero-warn)]">
                  {error}
                </p>
              )}

              <div className="pt-4 border-t border-[var(--kagero-border)] flex flex-col items-center gap-2.5 text-center pointer-coarse:gap-0">
                <p className="text-sm text-[var(--kagero-muted)]">
                  {t('すでにKageroを使っている場合')}
                </p>
                <button
                  type="button"
                  onClick={connectGoogleDrive}
                  disabled={loading}
                  className="kagero-link text-sm disabled:opacity-50 pointer-coarse:min-h-12"
                >
                  {t('Google Driveから引き継ぐ')}
                </button>
                <label className="kagero-link inline-flex cursor-pointer items-center text-sm pointer-coarse:min-h-12">
                  {t('バックアップ（.kagero.json）から戻す')}
                  <input
                    type="file"
                    accept=".json,.kagero.json"
                    onChange={(e) => void handleRestoreFromBackupFile(e)}
                    disabled={loading}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          ) : step === 'password' ? (
            <div className="space-y-6">
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleBackToWelcome}
                  className="kagero-hit kagero-link text-sm"
                >
                  {t('戻る')}
                </button>
                <h2 className="kagero-title-sm text-xl leading-snug text-[var(--kagero-text)]">
                  {t('マスターパスワードを決める')}
                </h2>
                <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
                  {t('Kageroを開くたびに入力する、ただひとつのパスワードです。')}
                </p>
              </div>

              <div
                role="note"
                className="kagero-notice-caution flex gap-3 p-3.5 text-sm leading-relaxed"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--kagero-warn)]" />
                <p>
                  {t(
                    'Kageroはマスターパスワードをどこにも保存しません。忘れても、開発者を含めて誰にも調べられません。紙に書いて、次の画面に出る'
                  )}
                  <strong className="text-[var(--kagero-warn)]">
                    {t('緊急用リカバリーキー‖文中')}
                  </strong>
                  {t('と一緒に、金庫などに保管してください。')}
                </p>
              </div>

              <form onSubmit={handleCreateVault} className="space-y-4">
                <MasterPasswordCreatorField
                  id="setup-pw"
                  value={password}
                  onChange={(nextValue) => {
                    setPassword(nextValue)
                    if (pendingVault && generatedKey) {
                      setPasswordEditedSincePrepare(true)
                    }
                  }}
                  writtenDown={passwordWrittenDown}
                  onWrittenDownChange={setPasswordWrittenDown}
                  strength={strength}
                  isPasswordValid={isPasswordValid}
                />

                {error && (
                  <p role="alert" className="text-sm text-[var(--kagero-warn)]">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={!isPasswordValid || !passwordWrittenDown || loading}
                  className="kagero-btn-primary w-full"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {hasPreparedRecoveryKey ? t('準備しています…') : t('準備しています…')}
                    </>
                  ) : (
                    t('次へ：緊急用リカバリーキーを保管')
                  )}
                </button>
              </form>
            </div>
          ) : step === 'recovery' ? (
            <div className="space-y-6">
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleBackToPassword}
                  className="kagero-hit kagero-link text-sm"
                >
                  {t('戻る')}
                </button>
                <h2 className="kagero-title-sm text-xl leading-snug text-[var(--kagero-text)]">
                  {t('緊急用リカバリーキーを保管')}
                </h2>
                <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
                  {t('マスターパスワードを忘れたときに、メモを取り戻すための鍵です。')}
                </p>
              </div>

              <div
                role="note"
                className="kagero-notice-caution flex gap-3 p-3.5 text-sm leading-relaxed"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--kagero-warn)]" />
                <p>
                  {t('このキーは今だけ表示されます。')}
                  <strong className="text-[var(--kagero-warn)]">
                    {t('このキーだけでメモを開ける')}
                  </strong>
                  {t(
                    'ため、写真やクラウドには残さず、紙に書き写してマスターパスワードの控えと一緒に金庫などに保管してください。'
                  )}
                </p>
              </div>

              <RecoveryKeyBlocks recoveryKey={generatedKey} />

              <form onSubmit={handleConfirmRecovery} className="space-y-4">
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--kagero-border)] bg-[var(--kagero-bg)]/50 p-3.5 text-sm text-[var(--kagero-text)]">
                  <input
                    type="checkbox"
                    checked={recoveryWrittenDown}
                    onChange={(e) => setRecoveryWrittenDown(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--kagero-accent)]"
                  />
                  <span>{t('緊急用リカバリーキーを紙に書き写しました')}</span>
                </label>

                <button
                  type="submit"
                  disabled={!recoveryWrittenDown}
                  className="kagero-btn-primary w-full"
                >
                  {t('次へ：マスターパスワードを思い出す')}
                </button>
              </form>
            </div>
          ) : (
            <MasterPasswordRecallStep
              inputId="setup-verify"
              description={t(
                'Step 01で決めたマスターパスワードを、画面を見ずに入力してください。思い出せないときは、控えた紙を見てもかまいません。'
              )}
              submitLabel={t('初期設定を終えて、Kageroを開く')}
              submittingLabel={t('確かめています…')}
              restartLabel={t('マスターパスワードを決め直す')}
              mismatchMessage={t('Step 01で決めたマスターパスワードと一致しません。')}
              onVerifyAndCommit={handleVerifyAndCommit}
              restartHint={t(
                '思い出せない場合は、マスターパスワードだけを決め直せます。緊急用リカバリーキーは、書き写したものをそのまま使えます。前のマスターパスワードの控えは捨ててください。'
              )}
              onRestart={restartPassword}
              onBack={handleBackToRecovery}
            />
          )}
        </div>
        {step === 'welcome' && (
          <div className="flex flex-wrap items-center justify-center gap-x-8">
            <PrivacyLink className="min-h-12" />
            <LanguageLink className="min-h-12" />
            {isUsageCounted() && (
              <p className="w-full text-balance text-center text-sm text-[var(--kagero-muted)]">
                {t('利用数の合計だけを集めています。設定で止められます。')}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
