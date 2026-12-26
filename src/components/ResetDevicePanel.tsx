import { AlertTriangle, Loader2 } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
import { t } from '@/i18n'
import { noteRepository } from '@/lib/db'

const resetConfirmationPhrase = () => t('初期化する')

interface ResetDevicePanelProps {
  inputId: string
  onReset: () => Promise<void>
  compact?: boolean
}

/**
 * 端末内データ初期化の共通確認UI。
 * 誤操作・他者による瞬間的な削除を防ぐため、不可逆性の同意チェックと確認文字列の両方を必須にする。
 * Google Drive上のデータは削除せず、端末内データと連携セッションのみを消去する。
 */
export function ResetDevicePanel({ inputId, onReset, compact = false }: ResetDevicePanelProps) {
  const [consent, setConsent] = useState(false)
  const [confirmText, setConfirmText] = useState('')
  const [resetting, setResetting] = useState(false)
  const [error, setError] = useState('')
  // 同期状態は暗号化していないので、ロック中でも件数を数えられる
  const [counts, setCounts] = useState<{ total: number; unsynced: number } | null>(null)

  useEffect(() => {
    let active = true
    noteRepository
      .listNotes({ includeDeleted: true })
      .then((records) => {
        if (!active) return
        setCounts({
          total: records.length,
          unsynced: records.filter((r) => r.sync_status !== 'synced').length
        })
      })
      .catch(() => {
        // 件数を読めなくても初期化はできる。一般的な注意書きだけを出す
      })
    return () => {
      active = false
    }
  }, [])

  const canSubmit =
    consent && confirmText.trim().toLowerCase() === resetConfirmationPhrase() && !resetting

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    setResetting(true)
    setError('')
    try {
      await onReset()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('初期化できませんでした。'))
    } finally {
      setResetting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className={compact ? 'space-y-3' : 'space-y-4'}>
      <div
        role="note"
        className="kagero-notice-caution flex gap-2.5 p-3 text-sm leading-relaxed text-[var(--kagero-text)]"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--kagero-warn)]" />
        <ul className="space-y-1">
          <li>{t('この端末のメモ、書き直す前の内容、暗号鍵がすべて消えます。')}</li>
          {counts && counts.unsynced > 0 ? (
            <li className="font-semibold text-[var(--kagero-warn)]">
              {t(
                'この端末のメモ{0}件（ゴミ箱を含む）のうち、{1}件はGoogle Driveに同期していません。初期化すると、二度と戻せません。',
                counts.total,
                counts.unsynced
              )}
            </li>
          ) : (
            <li>{t('Google Driveに同期していないメモは、二度と戻せません。')}</li>
          )}
          <li>{t('Google Driveにあるデータは消えません。この端末との接続だけが切れます。')}</li>
        </ul>
      </div>

      <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--kagero-border)] bg-[var(--kagero-bg)]/50 p-3 text-sm leading-relaxed text-[var(--kagero-text)]">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => {
            setConsent(e.target.checked)
            setError('')
          }}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--kagero-warn)]"
        />
        <span>{t('この端末のデータがすべて消え、元に戻せないことを理解しました')}</span>
      </label>

      <div className="space-y-1.5">
        <label className="block text-sm font-medium text-[var(--kagero-muted)]" htmlFor={inputId}>
          {t('確認のため「{0}」と入力してください', resetConfirmationPhrase())}
        </label>
        <input
          id={inputId}
          type="text"
          value={confirmText}
          onChange={(e) => {
            setConfirmText(e.target.value)
            setError('')
          }}
          placeholder={resetConfirmationPhrase()}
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

      <button type="submit" disabled={!canSubmit} className="kagero-btn-danger kagero-action">
        {resetting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            {t('初期化しています…')}
          </>
        ) : (
          t('この端末のデータを初期化する')
        )}
      </button>
    </form>
  )
}
