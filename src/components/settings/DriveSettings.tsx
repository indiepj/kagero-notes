import { Cloud, History, Loader2, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { PrivacyLink } from '@/components/PrivacyLink'
import { useConfirm } from '@/context/ConfirmContext'
import { useToast } from '@/context/ToastContext'
import { useVault } from '@/context/VaultContext'
import { t } from '@/i18n'
import type { DriveRevisionMeta } from '@/lib/sync'
import { cn, formatDateTime } from '@/lib/utils'
import { SettingsHeading } from './SettingsHeading'

/** Sync with Google Drive, and going back to an earlier key kept in its history */
export function DriveSettings({ onClose }: { onClose: () => void }) {
  const {
    googleConnected,
    googleAccountEmail,
    lastSyncAt,
    cloudSyncState,
    connectGoogleDrive,
    disconnectGoogle,
    syncNow,
    listDriveVaultRevisions,
    restoreDriveVaultRevision
  } = useVault()
  const { showSuccess, showError } = useToast()
  const confirm = useConfirm()

  const [driveRevisions, setDriveRevisions] = useState<DriveRevisionMeta[]>([])
  const [loadingDriveRevs, setLoadingDriveRevs] = useState(false)
  const [restoringRevId, setRestoringRevId] = useState<string | null>(null)

  return (
    <>
      <section className="kagero-section space-y-3 p-4">
        <SettingsHeading icon={Cloud} title={t('Google Driveとの同期')}>
          <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
            {t(
              'メモはまずこの端末に保存します。あなたのGoogle Driveにつなぐと、メモを暗号化してから自動で同期します。保存先はKagero専用の場所で、Google Driveのファイル一覧には出ません。'
            )}
          </p>
          <p className="text-sm leading-relaxed text-[var(--kagero-text)]">
            {t(
              '消したり書き直したりした内容も同期されます。今のメモを別に残しておくには、バックアップを保存してください。'
            )}
          </p>
          <PrivacyLink className="kagero-hit" />
        </SettingsHeading>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-xl border border-[var(--kagero-border)] bg-[var(--kagero-bg)]/50 px-3.5 py-3 text-sm">
          <dt className="text-[var(--kagero-muted)]">{t('状態')}</dt>
          <dd
            className={
              googleConnected
                ? 'font-semibold text-[var(--kagero-accent)]'
                : 'text-[var(--kagero-muted)]'
            }
          >
            {googleConnected
              ? t('つながっています')
              : t('つながっていません（この端末だけに保存）')}
          </dd>
          {googleConnected && (
            <>
              <dt className="text-[var(--kagero-muted)]">{t('アカウント')}</dt>
              <dd className="min-w-0 truncate">
                <span className="text-[var(--kagero-text)]">
                  {googleAccountEmail ?? t('調べています…')}
                </span>
              </dd>
            </>
          )}
          {lastSyncAt && (
            <>
              <dt className="text-[var(--kagero-muted)]">{t('最後の同期')}</dt>
              <dd className="tabular-nums text-[var(--kagero-text)]">
                {formatDateTime(lastSyncAt)}
              </dd>
            </>
          )}
        </dl>

        <div className="kagero-actions kagero-actions-card pt-1">
          {!googleConnected ? (
            <button type="button" onClick={connectGoogleDrive} className="kagero-btn-primary">
              {t('Google Driveにつなぐ')}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={async () => {
                  await disconnectGoogle()
                  setDriveRevisions([])
                  showSuccess(t('Google Driveとの接続を切りました'))
                }}
                className="kagero-btn-ghost"
              >
                {t('接続を切る')}
              </button>
              <button
                type="button"
                disabled={cloudSyncState === 'syncing'}
                onClick={() => void syncNow()}
                className="kagero-btn-primary"
              >
                <RefreshCw
                  className={cn('h-3.5 w-3.5', cloudSyncState === 'syncing' && 'animate-spin')}
                />
                {t('今すぐ同期する')}
              </button>
            </>
          )}
        </div>
      </section>

      {googleConnected && (
        <section className="kagero-section space-y-3 p-4">
          <SettingsHeading
            icon={History}
            title={t('以前のマスターパスワードと緊急用リカバリーキーに戻す')}
            tone="care"
          >
            <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
              {t(
                'マスターパスワードや緊急用リカバリーキーの変更がうまくいかなかったときに、Google Driveの履歴を使って、以前のマスターパスワードと緊急用リカバリーキーに戻せます。ふだんは使いません。'
              )}
            </p>
          </SettingsHeading>
          <button
            type="button"
            disabled={loadingDriveRevs}
            onClick={async () => {
              setLoadingDriveRevs(true)
              try {
                const revs = await listDriveVaultRevisions()
                setDriveRevisions(revs)
                if (revs.length === 0) {
                  showSuccess(t('戻せる日時はありませんでした'))
                }
              } catch (err) {
                showError(
                  t('戻せる日時を調べられませんでした'),
                  err instanceof Error ? err.message : undefined
                )
              } finally {
                setLoadingDriveRevs(false)
              }
            }}
            className="kagero-btn-ghost kagero-action"
          >
            {loadingDriveRevs && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {t('戻せる日時を探す')}
          </button>

          {driveRevisions.length > 0 && (
            <div className="space-y-2 pt-1">
              {driveRevisions.map((rev) => (
                <div
                  key={rev.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--kagero-border)] bg-[var(--kagero-bg)]/60 p-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[var(--kagero-text)]">
                      ID: <span className="font-mono">{rev.id}</span>
                    </p>
                    <p className="tabular-nums text-[var(--kagero-muted)]">
                      {formatDateTime(rev.modifiedTime)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={restoringRevId === rev.id}
                    onClick={async () => {
                      const ok = await confirm({
                        title: t('以前のマスターパスワードと緊急用リカバリーキーに戻しますか'),
                        description: t(
                          '{0} のマスターパスワードと緊急用リカバリーキーに戻します。戻すとロックされるので、そのときのマスターパスワードで開いてください。',
                          formatDateTime(rev.modifiedTime)
                        ),
                        confirmLabel: t('この日時に戻す')
                      })
                      if (!ok) return
                      setRestoringRevId(rev.id)
                      try {
                        await restoreDriveVaultRevision(rev.id)
                        showSuccess(
                          t('以前のマスターパスワードと緊急用リカバリーキーに戻しました'),
                          t('そのときのマスターパスワードで開いてください。')
                        )
                        onClose()
                      } catch (err) {
                        showError(
                          t('以前のマスターパスワードと緊急用リカバリーキーに戻せませんでした'),
                          err instanceof Error ? err.message : undefined
                        )
                      } finally {
                        setRestoringRevId(null)
                      }
                    }}
                    className="kagero-btn-ghost shrink-0"
                  >
                    {restoringRevId === rev.id ? t('戻しています…') : t('この日時に戻す')}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  )
}
