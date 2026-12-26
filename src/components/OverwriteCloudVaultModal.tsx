import { AlertTriangle, Check, Download, Loader2, X } from 'lucide-react'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { useModalBackHandler } from '@/hooks/useModalBackHandler'
import { useVisualViewportFrame } from '@/hooks/useVisualViewportFrame'
import { t } from '@/i18n'
import { triggerFileDownload } from '@/lib/backup'
import type { CloudVaultBackup, CloudVaultSummary } from '@/lib/cloudVault'
import { formatDateTime, formatFileTimestamp } from '@/lib/utils'
import { IconButton } from './IconButton'

const overwriteConfirmationPhrase = () => t('上書きする')

interface OverwriteCloudVaultModalProps {
  open: boolean
  remoteVaultId: string
  remoteCreatedAt: string
  googleAccountEmail: string | null
  onInspect: () => Promise<CloudVaultSummary>
  onBackup: (expectedRemoteVaultId: string) => Promise<CloudVaultBackup>
  onClose: () => void
  onConfirmOverwrite: (expectedRemoteVaultId: string) => Promise<void>
}

/**
 * vault_mismatch 発生時に、Google Drive 上の古いデータを削除してこの端末のデータで上書きする確認モーダル。
 * 何が消えるのかを判断できるように、クラウド側の作成日・最終更新日・メモの件数を見せ、
 * 削除の前に暗号化バックアップとして保存できるようにする（鍵がなくても書き出せる）。
 * 誤操作を防ぐため、不可逆性の同意チェックと確認文字列の両方を必須にする。
 */
export function OverwriteCloudVaultModal({
  open,
  remoteVaultId,
  remoteCreatedAt,
  googleAccountEmail,
  onInspect,
  onBackup,
  onClose,
  onConfirmOverwrite
}: OverwriteCloudVaultModalProps) {
  const [consent, setConsent] = useState(false)
  const [confirmInput, setConfirmInput] = useState('')
  const [overwriting, setOverwriting] = useState(false)
  const [error, setError] = useState('')
  const [summary, setSummary] = useState<CloudVaultSummary | 'loading' | 'failed'>('loading')
  const [backingUp, setBackingUp] = useState(false)
  const [backup, setBackup] = useState<{ saved: number; skipped: number } | null>(null)
  const [backupError, setBackupError] = useState('')
  const busy = overwriting || backingUp
  const dialogRef = useRef<HTMLDivElement>(null)

  useFocusTrap(dialogRef, open)
  useModalBackHandler(open && !busy, 'overwrite-cloud', onClose)
  const viewportFrame = useVisualViewportFrame(open)

  const canSubmit =
    consent && confirmInput.trim().toLowerCase() === overwriteConfirmationPhrase() && !busy

  useEffect(() => {
    if (!open || !remoteVaultId) {
      setConsent(false)
      setConfirmInput('')
      setError('')
      setBackup(null)
      setBackupError('')
    }
  }, [open, remoteVaultId])

  // biome-ignore lint/correctness/useExhaustiveDependencies: reload only when opened for another vault
  useEffect(() => {
    if (!open) return
    let active = true
    setSummary('loading')
    onInspect()
      .then((s) => active && setSummary(s))
      .catch(() => active && setSummary('failed'))
    return () => {
      active = false
    }
  }, [open, remoteVaultId])

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [busy, onClose, open])

  if (!open) return null

  const handleBackup = async () => {
    if (busy) return
    setBackingUp(true)
    setBackup(null)
    setBackupError('')
    try {
      const { archive, skippedNotes } = await onBackup(remoteVaultId)
      triggerFileDownload(
        JSON.stringify(archive, null, 2),
        `kagero-cloud-backup-${formatFileTimestamp()}.kagero.json`,
        'application/json;charset=utf-8'
      )
      setBackup({ saved: archive.notes.length, skipped: skippedNotes })
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : t('バックアップを保存できませんでした。'))
    } finally {
      setBackingUp(false)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setOverwriting(true)
    setError('')
    try {
      await onConfirmOverwrite(remoteVaultId)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('Google Driveのデータを上書きできませんでした。')
      )
    } finally {
      setOverwriting(false)
    }
  }

  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Backdrop dismiss; Escape key is handled on window */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop dismiss; Escape key is handled on window */}
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--kagero-text)]/60 p-4"
        // On phones, center within the visible area above the keyboard
        style={
          viewportFrame
            ? {
                bottom: 'auto',
                height: viewportFrame.height,
                transform: `translateY(${viewportFrame.offsetTop}px)`
              }
            : undefined
        }
        onClick={() => {
          if (!busy) onClose()
        }}
      >
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: Stops click propagation to backdrop */}
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label={t('Google Driveのデータを消して上書きする')}
          onClick={(e) => e.stopPropagation()}
          className="kagero-section relative max-h-full w-full max-w-lg space-y-5 overflow-y-auto overscroll-contain border-[var(--kagero-warn)]/40 p-5 sm:p-6"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="kagero-icon-well kagero-icon-well-warn">
                <AlertTriangle className="h-5 w-5" />
              </span>
              <div className="space-y-1">
                <h2 className="kagero-title-sm text-xl leading-snug text-[var(--kagero-warn)]">
                  {t('Google Driveのデータを消して上書きする')}
                </h2>
                <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
                  {t('Google Driveの古いデータを消して、この端末のデータを新しく保存します。')}
                </p>
              </div>
            </div>
            <IconButton
              icon={X}
              label={t('閉じる')}
              onClick={onClose}
              disabled={busy}
              className="-mr-3 shrink-0"
            />
          </div>

          <div className="space-y-3 rounded-xl border border-[var(--kagero-border)] bg-[var(--kagero-bg)]/60 p-3 text-sm">
            <p className="font-semibold text-[var(--kagero-text)]">
              {t('Google Driveから消えるデータ')}
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[var(--kagero-muted)]">
              <dt>{t('メモ')}</dt>
              <dd className="font-semibold text-[var(--kagero-text)]">
                {summary === 'loading'
                  ? t('数えています…')
                  : summary === 'failed'
                    ? t('数えられませんでした')
                    : t('{0}件（ゴミ箱を含む）', summary.noteCount)}
              </dd>
              <dt>{t('最後の変更')}</dt>
              <dd className="text-[var(--kagero-text)] tabular-nums">
                {typeof summary === 'object' && summary.lastModifiedAt
                  ? formatDateTime(summary.lastModifiedAt)
                  : '—'}
              </dd>
              <dt>{t('作成')}</dt>
              <dd className="text-[var(--kagero-text)] tabular-nums">
                {formatDateTime(remoteCreatedAt)}
              </dd>
              {googleAccountEmail && (
                <>
                  <dt>{t('アカウント')}</dt>
                  <dd className="break-all">{googleAccountEmail}</dd>
                </>
              )}
            </dl>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBackup()}
              className="kagero-btn-ghost w-full"
            >
              {backingUp ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : backup ? (
                <Check className="h-4 w-4" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              {backingUp
                ? t('ダウンロードしています…')
                : backup
                  ? t('{0}件のメモを保存しました', backup.saved)
                  : t('バックアップを保存する')}
            </button>
            {backup && backup.skipped > 0 && (
              <p role="alert" className="text-[var(--kagero-warn)]">
                {t(
                  '壊れているなどの理由で、{0}件はバックアップに入れられませんでした。',
                  backup.skipped
                )}
              </p>
            )}
            {backupError && (
              <p role="alert" className="text-[var(--kagero-warn)]">
                {backupError}
              </p>
            )}
            <p className="leading-relaxed text-[var(--kagero-muted)]">
              {t(
                'マスターパスワードが分からなくても保存できます。あとで開くには、そのデータのマスターパスワードか緊急用リカバリーキーが必要です。'
              )}
            </p>
          </div>

          <div
            role="note"
            className="kagero-notice-caution space-y-1.5 p-3 text-sm leading-relaxed text-[var(--kagero-text)]"
          >
            <ul className="list-disc space-y-1 pl-4">
              <li>
                {t(
                  'Google Driveにある古いデータ（すべてのメモ、暗号鍵のファイル、Google Driveの履歴）が消えます。'
                )}
              </li>
              <li>{t('一度消すと、二度と戻せません。')}</li>
              <li>
                {t(
                  '機種変更した端末や2台目の端末で、元のデータを使いたいときは、ここではなく「Google Driveのデータに切り替える」を選んでください。'
                )}
              </li>
            </ul>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--kagero-border)] bg-[var(--kagero-bg)]/50 p-3 text-sm leading-relaxed text-[var(--kagero-text)]">
              <input
                type="checkbox"
                checked={consent}
                disabled={overwriting}
                onChange={(e) => {
                  setConsent(e.target.checked)
                  setError('')
                }}
                className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--kagero-warn)]"
              />
              <span>
                {t(
                  'Google Driveの古いデータとGoogle Driveの履歴が消え、元に戻せないことを理解しました'
                )}
              </span>
            </label>

            <div className="space-y-1.5">
              <label
                className="block text-sm font-medium text-[var(--kagero-muted)]"
                htmlFor="overwrite-cloud-confirm"
              >
                {t('確認のため「{0}」と入力してください', overwriteConfirmationPhrase())}
              </label>
              <input
                id="overwrite-cloud-confirm"
                type="text"
                value={confirmInput}
                disabled={overwriting}
                onChange={(e) => {
                  setConfirmInput(e.target.value)
                  setError('')
                }}
                placeholder={overwriteConfirmationPhrase()}
                autoComplete="off"
                spellCheck={false}
                className="vault-input w-full px-3.5 py-2.5 text-base"
              />
            </div>

            {error && (
              <p role="alert" className="text-sm text-[var(--kagero-warn)]">
                {error}
              </p>
            )}

            <div className="kagero-actions">
              <button type="button" disabled={busy} onClick={onClose} className="kagero-btn-ghost">
                {t('やめる')}
              </button>
              <button type="submit" disabled={!canSubmit} className="kagero-btn-danger">
                {overwriting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t('上書きしています…')}
                  </>
                ) : (
                  t('消して、この端末のデータで上書きする')
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  )
}
