import { CheckCircle2, Loader2, RefreshCw, ShieldCheck, XCircle } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { useToast } from '@/context/ToastContext'
import { useVault } from '@/context/VaultContext'
import { VaultStaleError } from '@/context/vaultErrors'
import { t } from '@/i18n'
import type { VaultDocument } from '@/lib/crypto'
import { PasswordInput } from '../PasswordInput'
import { RecoveryKeyBlocks } from '../RecoveryKeyBlocks'
import { recoveryKeyInputHint } from '../recoveryKit'
import { SettingsHeading } from './SettingsHeading'

/** Checks the recovery key that was written down, or replaces it with a new one */
export function RecoveryKeySettings() {
  const { verifyHandHeldRecoveryKey, prepareRecoveryRotation, commitRecoveryRotation } = useVault()
  const { showSuccess } = useToast()

  const [testRecoveryInput, setTestRecoveryInput] = useState('')
  const [testRecoveryResult, setTestRecoveryResult] = useState<'idle' | 'ok' | 'ng'>('idle')
  const [testingRecovery, setTestingRecovery] = useState(false)

  const [rotatePassword, setRotatePassword] = useState('')
  const [rotating, setRotating] = useState(false)
  const [pendingRotation, setPendingRotation] = useState<{
    nextVault: VaultDocument
    recoveryKey: string
  } | null>(null)
  const [rotateWrittenDown, setRotateWrittenDown] = useState(false)
  const [rotateError, setRotateError] = useState('')

  const handleDryRunRecovery = async (e: FormEvent) => {
    e.preventDefault()
    if (!testRecoveryInput.trim()) return
    setTestingRecovery(true)
    setTestRecoveryResult('idle')
    try {
      const ok = await verifyHandHeldRecoveryKey(testRecoveryInput)
      setTestRecoveryResult(ok ? 'ok' : 'ng')
    } finally {
      setTestingRecovery(false)
    }
  }

  const handlePrepareRotation = async (e: FormEvent) => {
    e.preventDefault()
    if (!rotatePassword || rotating) return
    setRotating(true)
    setRotateError('')
    const pw = rotatePassword
    try {
      const prepared = await prepareRecoveryRotation(pw)
      setRotatePassword('')
      setPendingRotation(prepared)
      setRotateWrittenDown(false)
    } catch {
      setRotateError(t('今のマスターパスワードが違います。'))
    } finally {
      setRotating(false)
    }
  }

  const handleCommitRotation = async (e: FormEvent) => {
    e.preventDefault()
    if (!pendingRotation || !rotateWrittenDown) return
    setRotateError('')
    try {
      await commitRecoveryRotation(pendingRotation.nextVault)
      setPendingRotation(null)
      setRotateWrittenDown(false)
      showSuccess(
        t('新しい緊急用リカバリーキーに切り替えました'),
        t(
          '前の緊急用リカバリーキーでも、以前のバックアップやGoogle Driveの履歴は開けます。前の緊急用リカバリーキーを書き写した紙は、安全に処分してください。'
        )
      )
    } catch (err) {
      if (err instanceof VaultStaleError) {
        setPendingRotation(null)
        setRotateWrittenDown(false)
      }
      setRotateError(
        err instanceof Error ? err.message : t('緊急用リカバリーキーを切り替えられませんでした。')
      )
    }
  }

  return (
    <>
      {/* Dry-Run Verification */}
      <section className="kagero-section space-y-3 p-4">
        <SettingsHeading icon={ShieldCheck} title={t('書き写した緊急用リカバリーキーを確かめる')}>
          <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
            {t(
              '紙に書き写した緊急用リカバリーキーで、本当に開けるかを試します。データは何も変わりません。'
            )}
          </p>
        </SettingsHeading>
        <form onSubmit={handleDryRunRecovery} className="space-y-3">
          <textarea
            rows={2}
            value={testRecoveryInput}
            aria-label={t('確認する緊急用リカバリーキー')}
            onChange={(e) => {
              setTestRecoveryInput(e.target.value)
              setTestRecoveryResult('idle')
            }}
            placeholder="KG1-XXXX-XXXX-..."
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className="vault-input w-full px-3 py-2 font-mono text-base"
          />
          <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
            {recoveryKeyInputHint()}
          </p>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="submit"
              disabled={!testRecoveryInput.trim() || testingRecovery}
              className="kagero-btn-primary kagero-action"
            >
              {testingRecovery && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {t('確かめる')}
            </button>

            {testRecoveryResult === 'ok' && (
              <span
                role="status"
                className="inline-flex items-center gap-1 text-sm font-medium text-[var(--kagero-accent)]"
              >
                <CheckCircle2 className="h-4 w-4" />
                {t('合っています。いざというときに使えます。')}
              </span>
            )}
            {testRecoveryResult === 'ng' && (
              <span
                role="alert"
                className="inline-flex items-center gap-1 text-sm font-medium text-[var(--kagero-warn)]"
              >
                <XCircle className="h-4 w-4" />
                {t('合いません。書き間違いか、前の緊急用リカバリーキーです。')}
              </span>
            )}
          </div>
        </form>
      </section>

      {/* Rotate Recovery Key */}
      <section className="kagero-section space-y-3 p-4">
        <SettingsHeading
          icon={RefreshCw}
          title={t('新しい緊急用リカバリーキーに切り替える')}
          tone="care"
        >
          <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
            {t(
              '書き写した紙をなくしたときに使います。「切り替える」を押すまでは、今の緊急用リカバリーキーのままです。切り替えたあとも、以前のバックアップやGoogle Driveの履歴は、前の緊急用リカバリーキーで開けます。紙を人に見られたおそれがあるときは、「マスターパスワード」にある「緊急用リカバリーキーと一緒に作り直す」を使ってください。'
            )}
          </p>
        </SettingsHeading>

        {!pendingRotation ? (
          <form onSubmit={handlePrepareRotation} className="space-y-3">
            <PasswordInput
              label={t('今のマスターパスワード')}
              placeholder={t('今のマスターパスワード')}
              value={rotatePassword}
              onChange={setRotatePassword}
            />
            {rotateError && (
              <p role="alert" className="text-sm text-[var(--kagero-warn)]">
                {rotateError}
              </p>
            )}
            <button
              type="submit"
              disabled={!rotatePassword || rotating}
              className="kagero-btn-ghost kagero-action"
            >
              {rotating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {t('新しい緊急用リカバリーキーを作る')}
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <RecoveryKeyBlocks recoveryKey={pendingRotation.recoveryKey} />

            <form onSubmit={handleCommitRotation} className="space-y-3">
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--kagero-border)] bg-[var(--kagero-bg)]/50 p-3.5 text-sm text-[var(--kagero-text)]">
                <input
                  type="checkbox"
                  checked={rotateWrittenDown}
                  onChange={(e) => setRotateWrittenDown(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--kagero-accent)]"
                />
                <span>{t('緊急用リカバリーキーを紙に書き写しました')}</span>
              </label>
              {rotateError && (
                <p role="alert" className="text-sm text-[var(--kagero-warn)]">
                  {rotateError}
                </p>
              )}
              <div className="kagero-actions kagero-actions-card">
                <button
                  type="button"
                  onClick={() => {
                    setPendingRotation(null)
                    setRotateWrittenDown(false)
                    setRotateError('')
                  }}
                  className="kagero-btn-ghost"
                >
                  {t('やめる')}
                </button>
                <button type="submit" disabled={!rotateWrittenDown} className="kagero-btn-primary">
                  {t('切り替える')}
                </button>
              </div>
            </form>
          </div>
        )}
      </section>
    </>
  )
}
