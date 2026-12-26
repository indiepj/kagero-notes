import { Loader2 } from 'lucide-react'
import { NoteDashboard } from '@/components/NoteDashboard'
import { PrivacyOverlay } from '@/components/PrivacyOverlay'
import { PwaUpdateBanner } from '@/components/PwaUpdateBanner'
import { SetupVaultFlow } from '@/components/SetupVaultFlow'
import { UnlockVaultScreen } from '@/components/UnlockVaultScreen'
import { ConfirmProvider } from '@/context/ConfirmContext'
import { ToastProvider, useToast } from '@/context/ToastContext'
import { useVault, VaultProvider } from '@/context/VaultContext'
import { AUTO_LOCK_MS, useInactivityTimer } from '@/hooks/useInactivityTimer'
import { t, useLanguage } from '@/i18n'
import { useCoverAfterMs } from '@/lib/screenCovered'

function VaultShell() {
  const { isBooting, hasVault, isUnlocked, lockVault } = useVault()
  const { showInfo } = useToast()
  const overlayTimeoutMs = useCoverAfterMs()

  const { showOverlay, dismissOverlay } = useInactivityTimer({
    // On every screen: a recovery key or a password may be in sight before the notes are open
    enabled: !isBooting,
    overlayTimeoutMs,
    lockTimeoutMs: isUnlocked ? AUTO_LOCK_MS : Number.POSITIVE_INFINITY,
    onLock: () => {
      lockVault()
      showInfo(t('自動ロックしました'), t('5分間さわらなかったので、ロックしました。'))
    }
  })

  if (isBooting) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[var(--kagero-bg)] text-[var(--kagero-muted)] gap-2">
        <Loader2 className="h-5 w-5 animate-spin text-[var(--kagero-accent)]" />
        <span className="text-sm">{t('読み込んでいます…')}</span>
      </div>
    )
  }

  return (
    <>
      <PrivacyOverlay visible={showOverlay} locks={isUnlocked} onDismiss={dismissOverlay} />
      {!hasVault ? <SetupVaultFlow /> : !isUnlocked ? <UnlockVaultScreen /> : <NoteDashboard />}
    </>
  )
}

export default function App() {
  useLanguage()
  return (
    <ToastProvider>
      <ConfirmProvider>
        <VaultProvider>
          <VaultShell />
          <PwaUpdateBanner />
        </VaultProvider>
      </ConfirmProvider>
    </ToastProvider>
  )
}
