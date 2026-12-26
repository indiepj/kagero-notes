import { useVault } from '@/context/VaultContext'
import { t } from '@/i18n'
import { cn } from '@/lib/utils'

/**
 * On the first screen, after coming back from Google without any notes: why, and what to do. At the
 * top, because that is where the page opens.
 */
export function DriveHandoverNotice() {
  const {
    syncError,
    cloudSyncState,
    googleConnected,
    googleAccountEmail,
    lastSyncAt,
    connectGoogleDrive,
    syncNow
  } = useVault()

  const syncing = cloudSyncState === 'syncing'
  // It was reached and read, and still there is nothing here to open
  const empty = !syncError && !syncing && googleConnected && lastSyncAt !== null
  if (!syncError && !syncing && !empty) return null

  return (
    <div role="alert" className="kagero-section space-y-3 p-6 sm:p-8">
      <h2
        className={cn(
          'text-base leading-snug font-semibold',
          !syncing && 'text-[var(--kagero-warn)]'
        )}
      >
        {syncing
          ? t('Google Driveから読み込んでいます…')
          : empty
            ? t('Kageroのデータが見つかりませんでした')
            : t('Google Driveから引き継げませんでした')}
      </h2>
      {!syncing && (
        <>
          <p className="text-sm leading-relaxed [overflow-wrap:anywhere]">
            {empty
              ? t(
                  'つないだGoogle Drive{0}には、Kageroのデータがありません。前に使っていたアカウントか確かめてください。',
                  googleAccountEmail ? t('（{0}）', googleAccountEmail) : ''
                )
              : googleConnected
                ? t(
                    'つながりましたが、データを読み込めませんでした。しばらくしてから、もう一度お試しください。{0}',
                    t('（原因：{0}）', syncError ?? '')
                  )
                : syncError}
          </p>
          <button
            type="button"
            onClick={() => {
              if (googleConnected && !empty) void syncNow()
              else connectGoogleDrive()
            }}
            className="kagero-btn-ghost kagero-action"
          >
            {empty ? t('別のアカウントでつなぐ') : t('もう一度試す')}
          </button>
        </>
      )}
    </div>
  )
}
