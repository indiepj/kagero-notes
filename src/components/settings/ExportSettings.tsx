import { AlertTriangle, Loader2 } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { useToast } from '@/context/ToastContext'
import { useVault } from '@/context/VaultContext'
import { t } from '@/i18n'
import { triggerFileDownload } from '@/lib/backup'
import { formatFileTimestamp } from '@/lib/utils'
import { PasswordInput } from '../PasswordInput'
import { SettingsHeading } from './SettingsHeading'

/** Exports every note as plain Markdown, after asking for the master password again */
export function ExportSettings({ onOpenBackup }: { onOpenBackup: () => void }) {
  const { exportPlaintextZipWithReauth } = useVault()
  const { showSuccess } = useToast()

  const [escapeConsent, setEscapeConsent] = useState(false)
  const [escapeIncludeTrash, setEscapeIncludeTrash] = useState(false)
  const [escapePassword, setEscapePassword] = useState('')
  const [exportingEscape, setExportingEscape] = useState(false)
  const [escapeError, setEscapeError] = useState('')

  const handleExportPlaintext = async (e: FormEvent) => {
    e.preventDefault()
    if (!escapeConsent || !escapePassword || exportingEscape) return
    setExportingEscape(true)
    setEscapeError('')
    const pw = escapePassword
    try {
      const zipBytes = await exportPlaintextZipWithReauth(pw, escapeIncludeTrash)
      setEscapePassword('')
      triggerFileDownload(
        zipBytes,
        `kagero-plaintext-${formatFileTimestamp()}.zip`,
        'application/zip'
      )
      setEscapeConsent(false)
      showSuccess(
        t('メモをエクスポートしました'),
        t('暗号化されていないファイルです。使い終わったら削除してください。')
      )
    } catch {
      setEscapeError(t('マスターパスワードが違います。'))
    } finally {
      setExportingEscape(false)
    }
  }

  return (
    <>
      <p className="text-sm leading-relaxed text-[var(--kagero-text)]">
        {t('Kageroに戻せる形で残すには、')}
        <button type="button" onClick={onOpenBackup} className="kagero-link">
          {t('バックアップ')}
        </button>
        {t('を使ってください。')}
      </p>
      <section className="kagero-section space-y-4 border-[var(--kagero-warn)]/35 p-4">
        <SettingsHeading icon={AlertTriangle} title={t('暗号化せずにエクスポートする')} tone="warn">
          <p className="text-sm leading-relaxed text-[var(--kagero-text)]">
            {t('すべてのメモを、ほかのアプリでも開けるMarkdownファイルにして、ZIPにまとめます。')}
            <strong className="text-[var(--kagero-warn)]">
              {t('ZIPは暗号化されないので、誰でも読めます。')}
            </strong>
            {t('使い終わったら必ず削除してください。')}
          </p>
        </SettingsHeading>

        <form onSubmit={handleExportPlaintext} className="space-y-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm text-[var(--kagero-text)]">
            <input
              type="checkbox"
              checked={escapeIncludeTrash}
              onChange={(e) => setEscapeIncludeTrash(e.target.checked)}
              className="accent-[var(--kagero-accent)]"
            />
            {t('ゴミ箱のメモも含める')}
          </label>

          <label className="kagero-notice-caution flex cursor-pointer items-start gap-2 p-3 text-sm">
            <input
              type="checkbox"
              checked={escapeConsent}
              onChange={(e) => setEscapeConsent(e.target.checked)}
              className="mt-0.5 accent-[var(--kagero-warn)]"
            />
            <span>{t('誰でも読めるファイルが、この端末に保存されることを理解しました')}</span>
          </label>

          <PasswordInput
            label={t('今のマスターパスワード')}
            placeholder={t('今のマスターパスワード')}
            value={escapePassword}
            onChange={setEscapePassword}
            required
          />

          {escapeError && (
            <p role="alert" className="text-sm text-[var(--kagero-warn)]">
              {escapeError}
            </p>
          )}

          <button
            type="submit"
            disabled={!escapeConsent || !escapePassword || exportingEscape}
            className="kagero-btn-ghost kagero-action"
          >
            {exportingEscape && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {t('ZIPを保存する')}
          </button>
        </form>
      </section>
    </>
  )
}
