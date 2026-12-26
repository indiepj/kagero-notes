import { useCallback, useEffect, useRef, useState } from 'react'
import { t } from '@/i18n'
import { backupCloudVault, summarizeCloudVault } from '@/lib/cloudVault'
import { checkVaultSeal, sealVault, type VaultDocument, validateVaultDocument } from '@/lib/crypto'
import { noteRepository } from '@/lib/db'
import {
  AuthSessionError,
  createHttpDriveClient,
  type DriveRevisionMeta,
  disconnectGoogleDrive,
  runDeltaSync,
  startGoogleLogin,
  VAULT_FILENAME,
  type VaultMismatchResult,
  wipeCloudAppDataForVault
} from '@/lib/sync'
import { SyncLockTimeoutError, withSyncLock } from '@/lib/syncLock'
import { useToast } from './ToastContext'
import type { VaultCore } from './useVaultCore'
import { CloudUploadIncompleteError } from './vaultErrors'
import type { CloudSyncState, SyncNowOutcome } from './vaultTypes'

const AUTO_SYNC_DELAY_MS = 2500
const VISIBILITY_SYNC_COOLDOWN_MS = 30_000

/** Sync with Google Drive: when it runs, what came of it, and what to do with the data there */
export function useDriveSync({
  setVaultDoc,
  setVaultKey,
  vaultKeyRef,
  setAllNotes,
  lockIfRekeyed,
  refreshDirtyCount,
  loadDecryptedNotes
}: VaultCore) {
  const { showWarning } = useToast()
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )
  const [googleConnected, setGoogleConnected] = useState(false)
  const [googleAccountEmail, setGoogleAccountEmail] = useState<string | null>(null)
  const [cloudSyncState, setCloudSyncState] = useState<CloudSyncState>('idle')
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null)
  const [syncError, setSyncError] = useState<string | null>(null)
  const [vaultMismatch, setVaultMismatch] = useState<VaultMismatchResult | null>(null)

  const syncInFlightRef = useRef(false)
  const autoSyncTimerRef = useRef<number | null>(null)
  const lastSyncAttemptAtRef = useRef<number>(0)
  const autoSyncPausedRef = useRef<boolean>(false)
  const googleAccountEmailRef = useRef<string | null>(null)
  googleAccountEmailRef.current = googleAccountEmail

  const clearAutoSyncTimer = useCallback(() => {
    if (autoSyncTimerRef.current !== null) {
      window.clearTimeout(autoSyncTimerRef.current)
      autoSyncTimerRef.current = null
    }
  }, [])

  const refreshGoogleAccountEmail = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return
    try {
      const drive = createHttpDriveClient()
      const info = await drive.getUserInfo?.()
      if (info?.emailAddress) {
        setGoogleAccountEmail(info.emailAddress)
      }
    } catch (err) {
      if (err instanceof AuthSessionError && err.code === 'REAUTH_REQUIRED') {
        setGoogleAccountEmail(null)
      }
    }
  }, [])

  const syncNow = useCallback(
    async (options?: { silent?: boolean }): Promise<SyncNowOutcome> => {
      if (syncInFlightRef.current) return { status: 'busy' }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const msg = t('オフラインなので同期できません。メモはこの端末に保存してあります。')
        setSyncError(msg)
        return { status: 'offline', error: msg }
      }

      syncInFlightRef.current = true
      lastSyncAttemptAtRef.current = Date.now()
      setCloudSyncState('syncing')
      setSyncError(null)

      try {
        const drive = createHttpDriveClient()
        const result = await withSyncLock(async () => {
          await lockIfRekeyed()
          return await runDeltaSync({
            drive,
            vaultKey: vaultKeyRef.current
          })
        })

        if (result.status === 'vault_mismatch') {
          autoSyncPausedRef.current = true
          clearAutoSyncTimer()
          setVaultMismatch(result)
          setCloudSyncState('vault_mismatch')
          if (!googleAccountEmailRef.current) {
            void refreshGoogleAccountEmail()
          }
          if (options?.silent) {
            showWarning(
              t('Google Driveに別のデータがあります'),
              t('メモが消えるのを防ぐため、同期を止めました。一覧の上の案内を見てください。')
            )
          }
          return result
        }

        setVaultMismatch(null)
        autoSyncPausedRef.current = false
        setGoogleConnected(true)
        setCloudSyncState('idle')
        setLastSyncAt(result.syncedAt)
        if (!googleAccountEmailRef.current) {
          void refreshGoogleAccountEmail()
        }

        const latestMeta = await noteRepository.getVaultMeta()
        setVaultDoc(latestMeta?.vault ?? null)
        if (vaultKeyRef.current) {
          await loadDecryptedNotes(vaultKeyRef.current)
        } else {
          await refreshDirtyCount()
        }

        if (options?.silent && result.conflictCopiesCreated > 0) {
          showWarning(
            t('{0}件のメモは、両方の内容を残しました', result.conflictCopiesCreated),
            t('別の端末でも書き直していました。見比べて、要らないほうをゴミ箱へ移してください。')
          )
        }
        if (result.notesDeletedLocally > 0) {
          showWarning(
            t(
              'Google Driveから消えていたメモ{0}件を、ゴミ箱へ移しました',
              result.notesDeletedLocally
            ),
            t('要るメモなら、ゴミ箱から元に戻してください。')
          )
        }
        if (result.vaultRepaired) {
          showWarning(
            t('Google Driveにある暗号鍵のファイルを、この端末の正しいもので直しました'),
            t(
              'Google Driveにある暗号鍵のファイルが、壊れていたか、書き換えられていました。心当たりがなければ、Googleアカウントのパスワードを変えてください。'
            )
          )
        }
        if (result.vaultSuspect) {
          showWarning(
            t('暗号鍵のファイルが書き換えられたおそれがあります'),
            t(
              'メモは開けています。設定の「緊急用リカバリーキー」で、新しい緊急用リカバリーキーに切り替えてください。'
            )
          )
        }
        if (result.remoteInvalid.length > 0) {
          showWarning(
            t('Google Driveの壊れたメモ{0}件を、読み込みませんでした', result.remoteInvalid.length),
            t('この端末のメモは変わっていません。')
          )
        }

        return result
      } catch (err) {
        if (err instanceof AuthSessionError && err.code === 'REAUTH_REQUIRED') {
          autoSyncPausedRef.current = true
          clearAutoSyncTimer()
          setGoogleConnected(false)
          setGoogleAccountEmail(null)
          setCloudSyncState('reauth_required')
          setSyncError(err.message)
          return { status: 'reauth_required', error: err.message }
        }
        if (err instanceof SyncLockTimeoutError) {
          // Nothing went wrong and nothing was started: the other tab is still at it
          setCloudSyncState('idle')
          return options?.silent ? { status: 'busy' } : { status: 'error', error: err.message }
        }
        const msg =
          err instanceof Error ? err.message : t('同期できませんでした。もう一度お試しください。')
        setCloudSyncState('error')
        setSyncError(msg)
        // Part of the sync may have been written, so the unsynced count can have changed
        await refreshDirtyCount().catch(() => {})
        return { status: 'error', error: msg }
      } finally {
        syncInFlightRef.current = false
      }
    },
    [
      lockIfRekeyed,
      clearAutoSyncTimer,
      loadDecryptedNotes,
      refreshDirtyCount,
      refreshGoogleAccountEmail,
      showWarning,
      vaultKeyRef,
      setVaultDoc
    ]
  )

  const scheduleAutoSync = useCallback(() => {
    if (!googleConnected || !isOnline || autoSyncPausedRef.current) return
    if (autoSyncTimerRef.current !== null) {
      window.clearTimeout(autoSyncTimerRef.current)
    }
    autoSyncTimerRef.current = window.setTimeout(() => {
      autoSyncTimerRef.current = null
      if (autoSyncPausedRef.current) return
      void syncNow({ silent: true })
    }, AUTO_SYNC_DELAY_MS)
  }, [googleConnected, isOnline, syncNow])

  // Track online/offline transitions
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true)
      if (googleConnected && !autoSyncPausedRef.current) {
        if (!googleAccountEmailRef.current) {
          void refreshGoogleAccountEmail()
        }
        void syncNow({ silent: true })
      }
    }
    const handleOffline = () => setIsOnline(false)

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [googleConnected, refreshGoogleAccountEmail, syncNow])

  // Auto-sync when returning to the app/tab (cooldown prevents API bursts on quick tab switches)
  useEffect(() => {
    const handleVisibilityChange = async () => {
      if (document.visibilityState !== 'visible' || (await lockIfRekeyed())) return
      if (!googleConnected || !isOnline || !vaultKeyRef.current) return
      if (autoSyncPausedRef.current || syncInFlightRef.current) return
      if (Date.now() - lastSyncAttemptAtRef.current < VISIBILITY_SYNC_COOLDOWN_MS) return
      void syncNow({ silent: true })
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [googleConnected, isOnline, syncNow, vaultKeyRef, lockIfRekeyed])

  const connectGoogleDrive = useCallback(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      showWarning(t('つなげませんでした'), t('オフラインなので、Google Driveにつなげません。'))
      return
    }
    startGoogleLogin()
  }, [showWarning])

  const adoptCloudVault = useCallback(async () => {
    // Local data is wiped before the cloud copy is fetched, so never start without a connection
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error(t('オフラインなので、Google Driveのデータに切り替えられません。'))
    }
    autoSyncPausedRef.current = false
    await noteRepository.clearAllData()
    setVaultKey(null)
    setAllNotes([])
    setVaultDoc(null)
    setVaultMismatch(null)
    await syncNow()
  }, [syncNow, setVaultDoc, setAllNotes, setVaultKey])

  const inspectCloudVault = useCallback(() => summarizeCloudVault(createHttpDriveClient()), [])

  const exportCloudVaultBackup = useCallback(
    (expectedRemoteVaultId: string) =>
      backupCloudVault(createHttpDriveClient(), expectedRemoteVaultId),
    []
  )

  const overwriteCloudVaultWithLocal = useCallback(
    async (expectedRemoteVaultId: string) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        throw new Error(t('オフラインなので、Google Driveのデータを上書きできません。'))
      }
      if (syncInFlightRef.current) {
        throw new Error(t('今、同期しています。終わってから、もう一度お試しください。'))
      }
      const localMeta = await noteRepository.getVaultMeta()
      if (!localMeta) {
        throw new Error(t('この端末にデータがありません。'))
      }

      syncInFlightRef.current = true
      setCloudSyncState('syncing')
      setSyncError(null)
      try {
        const drive = createHttpDriveClient()
        await withSyncLock(() => wipeCloudAppDataForVault(drive, expectedRemoteVaultId))
        // Clear any stale drive metadata on local vault_meta so syncNow uploads cleanly via createFile
        await noteRepository.saveVaultMeta(localMeta.vault, {
          drive_file_id: null,
          last_synced_md5: null,
          dirty: true
        })
        setVaultMismatch(null)
        autoSyncPausedRef.current = false
      } catch (err) {
        if (err instanceof AuthSessionError && err.code === 'REAUTH_REQUIRED') {
          setGoogleConnected(false)
          setGoogleAccountEmail(null)
          setCloudSyncState('reauth_required')
          setSyncError(err.message)
        } else {
          setCloudSyncState('vault_mismatch')
          setSyncError(
            err instanceof Error ? err.message : t('Google Driveのデータを消せませんでした。')
          )
        }
        throw err
      } finally {
        syncInFlightRef.current = false
      }

      const outcome = await syncNow()
      if (outcome.status !== 'ok') {
        throw new CloudUploadIncompleteError('error' in outcome ? outcome.error : undefined)
      }
    },
    [syncNow]
  )

  const listDriveVaultRevisions = useCallback(async (): Promise<DriveRevisionMeta[]> => {
    const drive = createHttpDriveClient()
    const files = await drive.listAppDataFiles()
    const vaultFile = files.find((f) => f.name === VAULT_FILENAME)
    if (!vaultFile) return []
    return await drive.listRevisions(vaultFile.id)
  }, [])

  const restoreDriveVaultRevision = useCallback(
    async (revisionId: string): Promise<void> => {
      const vaultKey = vaultKeyRef.current
      if (!vaultKey) {
        throw new Error(t('ロックされています。開いてから、もう一度お試しください。'))
      }
      const drive = createHttpDriveClient()
      const files = await drive.listAppDataFiles()
      const vaultFile = files.find((f) => f.name === VAULT_FILENAME)
      if (!vaultFile) {
        throw new Error(t('Google Driveに暗号鍵のファイルが見つかりませんでした。'))
      }
      const rawCurrent = await drive.downloadFile(vaultFile.id)
      const currentRemote = JSON.parse(rawCurrent) as unknown
      if (!validateVaultDocument(currentRemote)) {
        throw new Error(t('Google Driveにある暗号鍵のファイルが壊れています。'))
      }
      const raw = await drive.downloadRevision(vaultFile.id, revisionId)
      const parsed = JSON.parse(raw) as unknown
      if (
        !validateVaultDocument(parsed) ||
        (await checkVaultSeal(parsed, vaultKey)) === 'invalid'
      ) {
        throw new Error(t('選んだ日時の暗号鍵のファイルは壊れているため、戻せません。'))
      }
      const localMeta = await noteRepository.getVaultMeta()
      if (
        parsed.vault_id !== currentRemote.vault_id ||
        (localMeta && parsed.vault_id !== localMeta.vault.vault_id)
      ) {
        throw new Error(t('選んだ日時の暗号鍵のファイルは、別のデータのものです。'))
      }
      const nextVersion =
        Math.max(currentRemote.version, localMeta?.vault.version ?? 0, parsed.version) + 1
      const restoredAt = new Date().toISOString()
      const { seal: _, ...unsealed } = parsed
      const nextVault: VaultDocument = {
        ...unsealed,
        version: nextVersion,
        updated_at: restoredAt,
        slots: {
          password: {
            ...parsed.slots.password,
            updated_at: restoredAt
          },
          recovery: {
            ...parsed.slots.recovery,
            updated_at: restoredAt
          }
        }
      }
      const restoredVault = await sealVault(nextVault, vaultKey)
      const updated = await drive.updateFile(vaultFile.id, JSON.stringify(restoredVault))
      await noteRepository.saveVaultMeta(restoredVault, {
        drive_file_id: updated.id,
        last_synced_md5: updated.md5Checksum ?? null,
        dirty: false
      })
      setVaultDoc(restoredVault)
      setVaultKey(null)
      setAllNotes([])
      await refreshDirtyCount()
    },
    [refreshDirtyCount, setVaultKey, setVaultDoc, setAllNotes, vaultKeyRef]
  )

  const forgetSync = useCallback(() => {
    clearAutoSyncTimer()
    autoSyncPausedRef.current = false
    setGoogleConnected(false)
    setGoogleAccountEmail(null)
    setCloudSyncState('idle')
    setSyncError(null)
    setVaultMismatch(null)
  }, [clearAutoSyncTimer])

  const disconnectGoogle = useCallback(async () => {
    clearAutoSyncTimer()
    await disconnectGoogleDrive()
    forgetSync()
  }, [clearAutoSyncTimer, forgetSync])

  return {
    /** For the screens */
    api: {
      isOnline,
      googleConnected,
      googleAccountEmail,
      cloudSyncState,
      lastSyncAt,
      syncError,
      vaultMismatch,
      connectGoogleDrive,
      disconnectGoogle,
      syncNow,
      adoptCloudVault,
      inspectCloudVault,
      exportCloudVaultBackup,
      overwriteCloudVaultWithLocal,
      listDriveVaultRevisions,
      restoreDriveVaultRevision
    },
    autoSyncPausedRef,
    clearAutoSyncTimer,
    forgetSync,
    refreshGoogleAccountEmail,
    scheduleAutoSync,
    setCloudSyncState,
    setGoogleAccountEmail,
    setGoogleConnected,
    setLastSyncAt,
    setSyncError
  }
}

export type DriveSync = ReturnType<typeof useDriveSync>
