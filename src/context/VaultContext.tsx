import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react'
import { useShallowStable } from '@/hooks/useShallowStable'
import { t } from '@/i18n'
import { terminateKdfWorker } from '@/lib/crypto'
import { noteRepository } from '@/lib/db'
import { handOverKey, takeBackKey } from '@/lib/keyHandoff'
import {
  checkGoogleConnectionStatus,
  clearCachedAccessToken,
  disconnectGoogleDrive
} from '@/lib/sync'
import { forgetUsage, isUncountedToday } from '@/lib/usage'
import { useToast } from './ToastContext'
import { useBackups } from './useBackups'
import { useDriveSync } from './useDriveSync'
import { useNotes } from './useNotes'
import { useRekey } from './useRekey'
import { useVaultCore } from './useVaultCore'
import { useVaultKeys } from './useVaultKeys'
import type { VaultContextValue } from './vaultTypes'

export type { DecryptedNote } from '@/lib/decryptedNote'
export type { DecryptedRevision } from './vaultTypes'

const VaultContext = createContext<VaultContextValue | null>(null)

/**
 * Everything the screens know and do about the vault. This file starts it, locks it and erases it;
 * the rest is in the hooks it puts together.
 */
export function VaultProvider({ children }: { children: ReactNode }) {
  const { clearToasts } = useToast()
  const [isBooting, setIsBooting] = useState(true)
  const [storagePersisted, setStoragePersisted] = useState<boolean | null>(null)

  const core = useVaultCore()
  const sync = useDriveSync(core)
  const keys = useVaultKeys(core, sync)
  const notes = useNotes(core, sync)
  const backups = useBackups(core, sync)
  const rekey = useRekey(core, sync)

  const {
    vaultDoc,
    setVaultDoc,
    vaultKey,
    setVaultKey,
    vaultKeyRef,
    vaultDocRef,
    setAllNotes,
    dirtyCount,
    setDirtyCount,
    refreshDirtyCount,
    loadDecryptedNotes,
    runPostUnlockTasks
  } = core
  const {
    api: { syncNow },
    clearAutoSyncTimer,
    forgetSync,
    refreshGoogleAccountEmail,
    setCloudSyncState,
    setGoogleAccountEmail,
    setGoogleConnected,
    setLastSyncAt,
    setSyncError
  } = sync

  // Initial boot: read local IndexedDB, check OAuth callback params & Drive connection
  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const [meta, savedLastSync] = await Promise.all([
          noteRepository.getVaultMeta(),
          noteRepository.getAppMeta('last_sync_at')
        ])
        if (active) {
          setVaultDoc(meta?.vault ?? null)
          setLastSyncAt(savedLastSync)
        }
        await refreshDirtyCount()

        const keptKey = meta ? await takeBackKey(meta.vault.vault_id) : null
        if (keptKey) {
          setVaultKey(keptKey)
          vaultKeyRef.current = keptKey
          await loadDecryptedNotes(keptKey)
          await runPostUnlockTasks(keptKey)
        }

        if (navigator.storage?.persist) {
          const persisted = await navigator.storage.persist().catch(() => false)
          if (active) setStoragePersisted(persisted)
        }

        // Clean up OAuth redirect query params if present
        const params = new URLSearchParams(window.location.search)
        const authStatus = params.get('auth')
        const authError = params.get('auth_error')
        if (authStatus || authError) {
          window.history.replaceState({}, '', window.location.pathname)
        }
        if (authError && active) {
          setSyncError(
            authError === 'access_denied'
              ? t('Googleの画面で許可されなかったので、つなげませんでした。')
              : t('Google Driveにつなげませんでした（{0}）。', authError)
          )
          setCloudSyncState('error')
        }

        const connected = await checkGoogleConnectionStatus({ count: Boolean(meta) })
        if (active) {
          setGoogleConnected(connected)
          if (connected) {
            void refreshGoogleAccountEmail()
          } else {
            setGoogleAccountEmail(null)
            if (authStatus === 'connected') {
              setSyncError(t('Google Driveにつなげませんでした（{0}）。', 'not_connected'))
              setCloudSyncState('error')
            }
          }
        }

        // Pull cloud Vault on a brand-new device, or run initial sync right after OAuth connection
        if (connected && (!meta || authStatus === 'connected')) {
          await syncNow({ silent: Boolean(meta) })
        } else if (connected && keptKey && navigator.onLine) {
          void syncNow({ silent: true })
        }
      } finally {
        if (active) setIsBooting(false)
      }
    })()

    return () => {
      active = false
      clearAutoSyncTimer()
    }
  }, [
    loadDecryptedNotes,
    refreshDirtyCount,
    refreshGoogleAccountEmail,
    runPostUnlockTasks,
    syncNow,
    setGoogleAccountEmail,
    setVaultDoc,
    vaultKeyRef,
    setSyncError,
    setCloudSyncState,
    setVaultKey,
    setLastSyncAt,
    setGoogleConnected,
    clearAutoSyncTimer
  ])

  // An open vault stays open when its page is reloaded (see keyHandoff.ts). A locked one has no key
  // to hand over
  useEffect(() => {
    const handlePageHide = () => {
      if (vaultDoc && vaultKeyRef.current) handOverKey(vaultDoc.vault_id, vaultKeyRef.current)
    }
    window.addEventListener('pagehide', handlePageHide)
    return () => window.removeEventListener('pagehide', handlePageHide)
  }, [vaultDoc, vaultKeyRef])

  const lockVault = useCallback(() => {
    clearAutoSyncTimer()
    setVaultKey(null)
    vaultKeyRef.current = null
    setAllNotes([])
    clearCachedAccessToken()
    terminateKdfWorker()
    clearToasts()
  }, [clearAutoSyncTimer, clearToasts, setAllNotes, setVaultKey, vaultKeyRef])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !vaultDocRef.current) return
      if (isUncountedToday()) void checkGoogleConnectionStatus({ count: true })
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [vaultDocRef])

  const resetLocalDeviceData = useCallback(async () => {
    clearAutoSyncTimer()
    try {
      await disconnectGoogleDrive()
    } catch {
      // Offline or session already expired: still clear cached token and proceed with local wipe
      clearCachedAccessToken()
    }
    await noteRepository.clearAllData()
    forgetUsage()
    try {
      // Written by versions before notes were sorted by hand
      localStorage.removeItem('kagero_notes_sort_pref')
    } catch {
      // Ignore storage access errors
    }
    terminateKdfWorker()
    setVaultDoc(null)
    setVaultKey(null)
    vaultKeyRef.current = null
    setAllNotes([])
    setDirtyCount(0)
    setLastSyncAt(null)
    forgetSync()
    clearToasts()
  }, [
    clearAutoSyncTimer,
    clearToasts,
    forgetSync,
    setAllNotes,
    setDirtyCount,
    setLastSyncAt,
    setVaultDoc,
    setVaultKey,
    vaultKeyRef
  ])

  const value = useShallowStable<VaultContextValue>({
    isBooting,
    storagePersisted,
    hasVault: vaultDoc !== null,
    vaultDoc,
    isUnlocked: vaultKey !== null,
    dirtyCount,
    lockVault,
    resetLocalDeviceData,
    ...sync.api,
    ...keys,
    ...notes,
    ...backups,
    ...rekey
  })

  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>
}

export function useVault() {
  const ctx = useContext(VaultContext)
  if (!ctx) {
    throw new Error('useVault must be used within VaultProvider')
  }
  return ctx
}
