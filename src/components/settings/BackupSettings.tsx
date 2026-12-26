import { CloudUpload, Loader2, Upload } from 'lucide-react'
import { type ChangeEvent, type FormEvent, useState } from 'react'
import { useToast } from '@/context/ToastContext'
import { useVault } from '@/context/VaultContext'
import { t } from '@/i18n'
import {
  type BackupDryRunResult,
  dryRunVerifyBackup,
  type EncryptedBackupArchive,
  parseAndVerifyBackupArchive,
  triggerFileDownload
} from '@/lib/backup'
import { cn, formatFileTimestamp } from '@/lib/utils'
import { PasswordInput } from '../PasswordInput'
import { recoveryKeyInputHint } from '../recoveryKit'
import { SettingsHeading } from './SettingsHeading'

/** Saves an encrypted backup, checks that one opens, and adds its notes to these */
export function BackupSettings() {
  const { vaultDoc, exportEncryptedBackupArchive, mergeBackupArchive } = useVault()
  const { showSuccess, showError } = useToast()

  const [includeTrashInBackup, setIncludeTrashInBackup] = useState(true)
  const [exportingBackup, setExportingBackup] = useState(false)
  const [loadedArchive, setLoadedArchive] = useState<EncryptedBackupArchive | null>(null)
  const [loadedArchiveName, setLoadedArchiveName] = useState('')
  const [backupLoadError, setBackupLoadError] = useState('')
  const [verifyCredType, setVerifyCredType] = useState<'password' | 'recovery'>('password')
  const [verifyCredValue, setVerifyCredValue] = useState('')
  const [dryRunResult, setDryRunResult] = useState<BackupDryRunResult | null>(null)
  const [runningDryRun, setRunningDryRun] = useState(false)
  const [mergingBackup, setMergingBackup] = useState(false)

  if (!vaultDoc) return null

  const handleExportBackup = async () => {
    setExportingBackup(true)
    try {
      const archive = await exportEncryptedBackupArchive(includeTrashInBackup)
      const json = JSON.stringify(archive, null, 2)
      triggerFileDownload(
        json,
        `kagero-backup-${formatFileTimestamp()}.kagero.json`,
        'application/json;charset=utf-8'
      )
      showSuccess(
        t('バックアップを保存しました'),
        t('{0}件のメモが入っています。', archive.notes.length)
      )
    } catch (err) {
      showError(
        t('バックアップを保存できませんでした'),
        err instanceof Error ? err.message : undefined
      )
    } finally {
      setExportingBackup(false)
    }
  }

  const handleSelectBackupFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setBackupLoadError('')
    setDryRunResult(null)
    setLoadedArchive(null)
    setLoadedArchiveName(file.name)

    try {
      const text = await file.text()
      const archive = await parseAndVerifyBackupArchive(text)
      setLoadedArchive(archive)
      showSuccess(
        t('ファイルは壊れていません'),
        t('{0}件のメモが見つかりました。', archive.notes.length)
      )
    } catch (err) {
      setBackupLoadError(
        err instanceof Error ? err.message : t('バックアップを読み込めませんでした。')
      )
    } finally {
      e.target.value = ''
    }
  }

  const handleDryRunBackup = async (e: FormEvent) => {
    e.preventDefault()
    if (!loadedArchive || !verifyCredValue) return
    setRunningDryRun(true)
    setDryRunResult(null)
    const credValue = verifyCredValue
    try {
      const res = await dryRunVerifyBackup(loadedArchive, {
        type: verifyCredType,
        value: credValue
      })
      setDryRunResult(res)
    } finally {
      setRunningDryRun(false)
    }
  }

  const handleMergeBackup = async () => {
    if (!loadedArchive || mergingBackup) return
    const isForeignVault = loadedArchive.vault.vault_id !== vaultDoc.vault_id
    if (isForeignVault && !verifyCredValue) {
      showError(
        t('マスターパスワードか緊急用リカバリーキーが必要です'),
        t(
          '別のデータのバックアップです。そのバックアップのマスターパスワードか緊急用リカバリーキーを入力してください。'
        )
      )
      return
    }

    setMergingBackup(true)
    try {
      const summary = await mergeBackupArchive(
        loadedArchive,
        isForeignVault ? { type: verifyCredType, value: verifyCredValue } : undefined
      )
      setVerifyCredValue('')
      const parts = [
        [summary.added, t('追加')],
        [summary.restored, t('ゴミ箱から戻した')],
        [summary.conflictCopies, t('内容が違うので両方残した')],
        [summary.skipped, t('今と同じなので足さなかった')]
      ] as const
      showSuccess(
        summary.added + summary.restored + summary.conflictCopies > 0
          ? t('メモを戻しました')
          : t('戻すメモはありませんでした'),
        parts
          .filter(([count]) => count > 0)
          .map(([count, label]) => t('{0} {1}件', label, count))
          .join(t('、'))
      )
    } catch (err) {
      showError(t('メモを戻せませんでした'), err instanceof Error ? err.message : undefined)
    } finally {
      setMergingBackup(false)
    }
  }

  /** What was typed goes: a password must not turn up in the field for the key, which is readable */
  const chooseCredential = (type: typeof verifyCredType) => {
    setVerifyCredType(type)
    setVerifyCredValue('')
  }

  return (
    <>
      {/* Export */}
      <section className="kagero-section space-y-3 p-4">
        <SettingsHeading icon={CloudUpload} title={t('バックアップを保存する')}>
          <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
            {t(
              'すべてのメモを、暗号化したまま1つのファイルにします。中身はマスターパスワードか緊急用リカバリーキーがないと読めないので、外付けドライブやほかのクラウドにも置けます。'
            )}
          </p>
        </SettingsHeading>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-[var(--kagero-text)]">
          <input
            type="checkbox"
            checked={includeTrashInBackup}
            onChange={(e) => setIncludeTrashInBackup(e.target.checked)}
            className="accent-[var(--kagero-accent)]"
          />
          {t('ゴミ箱のメモも含める')}
        </label>
        <button
          type="button"
          disabled={exportingBackup}
          onClick={() => void handleExportBackup()}
          className="kagero-btn-primary kagero-action"
        >
          {exportingBackup && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {t('バックアップを保存する')}
        </button>
      </section>

      {/* Dry-run Verify & Merge Import */}
      <section className="kagero-section space-y-3.5 p-4">
        <SettingsHeading icon={Upload} title={t('バックアップから戻す')}>
          <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
            {t(
              '保存しておいたファイル（.kagero.json）のメモを、今のメモに足します。今のメモは上書きしません。同じメモで内容が違うときは、両方を残します。'
            )}
          </p>
        </SettingsHeading>

        <label className="kagero-btn-ghost kagero-action cursor-pointer">
          {t('ファイルを選ぶ')}
          <input
            type="file"
            accept=".json,.kagero.json"
            onChange={(e) => void handleSelectBackupFile(e)}
            className="hidden"
          />
        </label>

        {backupLoadError && (
          <p role="alert" className="text-sm text-[var(--kagero-warn)]">
            {backupLoadError}
          </p>
        )}

        {loadedArchive && (
          <div className="space-y-3 rounded-xl border border-[var(--kagero-border)] bg-[var(--kagero-bg)]/60 p-3.5">
            <div className="space-y-0.5 text-sm">
              <p className="font-semibold text-[var(--kagero-text)]">{loadedArchiveName}</p>
              <p className="text-[var(--kagero-muted)]">
                {t(
                  '壊れていません。メモ{0}件、{1}',
                  loadedArchive.notes.length,
                  loadedArchive.vault.vault_id === vaultDoc.vault_id
                    ? t('今と同じデータです')
                    : t('今とは別のデータです（戻すには、下の入力が必要です）')
                )}
              </p>
            </div>

            <form onSubmit={handleDryRunBackup} className="space-y-2.5">
              <div className="flex gap-4 text-sm text-[var(--kagero-text)]">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    checked={verifyCredType === 'password'}
                    onChange={() => chooseCredential('password')}
                    className="accent-[var(--kagero-accent)]"
                  />
                  {t('マスターパスワード')}
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    checked={verifyCredType === 'recovery'}
                    onChange={() => chooseCredential('recovery')}
                    className="accent-[var(--kagero-accent)]"
                  />
                  {t('緊急用リカバリーキー')}
                </label>
              </div>

              {verifyCredType === 'password' ? (
                <PasswordInput
                  label={t('バックアップのマスターパスワード')}
                  placeholder={t('バックアップのマスターパスワード')}
                  value={verifyCredValue}
                  onChange={setVerifyCredValue}
                />
              ) : (
                <input
                  type="text"
                  value={verifyCredValue}
                  onChange={(e) => setVerifyCredValue(e.target.value)}
                  placeholder="KG1-XXXX-..."
                  aria-label={t('バックアップの緊急用リカバリーキー')}
                  autoComplete="off"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  className="vault-input w-full px-3.5 py-2.5 text-base"
                />
              )}
              {verifyCredType === 'recovery' && (
                <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
                  {recoveryKeyInputHint()}
                </p>
              )}

              <div className="kagero-actions kagero-actions-card">
                <button
                  type="submit"
                  disabled={!verifyCredValue || runningDryRun}
                  className="kagero-btn-ghost"
                >
                  {runningDryRun && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {t('開けるか試す')}
                </button>

                <button
                  type="button"
                  disabled={mergingBackup}
                  onClick={() => void handleMergeBackup()}
                  className="kagero-btn-primary"
                >
                  {mergingBackup && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {t('今のメモに足す')}
                </button>
              </div>
            </form>

            {dryRunResult && (
              <div
                role={dryRunResult.ok ? 'status' : 'alert'}
                className={cn(
                  'p-2.5 text-sm',
                  dryRunResult.ok
                    ? 'kagero-notice-info text-[var(--kagero-accent)]'
                    : 'kagero-notice-caution text-[var(--kagero-warn)]'
                )}
              >
                {dryRunResult.ok
                  ? t('{0}件のメモを、すべて開けました。', dryRunResult.totalNotes)
                  : t(
                      '開けませんでした。{0}（{1}件のうち{2}件は開けました）',
                      dryRunResult.error,
                      dryRunResult.totalNotes,
                      dryRunResult.decryptedCount
                    )}
              </div>
            )}
          </div>
        )}
      </section>
    </>
  )
}
