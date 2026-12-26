import { useCallback } from 'react'
import { t } from '@/i18n'
import {
  changeMasterPassword,
  createVault,
  importNonExtractableVaultKey,
  rotateRecoveryKey,
  unlockVaultWithPassword,
  unlockVaultWithRecoveryKey,
  type VaultDocument,
  verifyRecoveryKeyAgainstVault
} from '@/lib/crypto'
import { noteRepository } from '@/lib/db'
import { useToast } from './ToastContext'
import type { DriveSync } from './useDriveSync'
import type { VaultCore } from './useVaultCore'
import { VaultStaleError } from './vaultErrors'

/** Refuses a prepared change if the vault was changed meanwhile, in another tab or by sync */
async function assertVaultVersionUnchanged(nextVault: VaultDocument): Promise<void> {
  const currentMeta = await noteRepository.getVaultMeta()
  const expectedBaseVersion = nextVault.version - 1
  if (
    !currentMeta ||
    currentMeta.vault.vault_id !== nextVault.vault_id ||
    currentMeta.vault.version !== expectedBaseVersion
  ) {
    throw new VaultStaleError()
  }
}

/** Setting up, unlocking, and changing the master password and the recovery key */
export function useVaultKeys(
  {
    vaultDoc,
    setVaultDoc,
    setVaultKey,
    vaultKeyRef,
    refreshDirtyCount,
    loadDecryptedNotes,
    runPostUnlockTasks
  }: VaultCore,
  { api: { googleConnected, syncNow }, autoSyncPausedRef, forgetSync, scheduleAutoSync }: DriveSync
) {
  const { showWarning } = useToast()

  // Step 1 of setup: generate Vault in memory ONLY (do NOT persist until recovery key is confirmed)
  const prepareNewVault = useCallback(async (masterPassword: string) => {
    return await createVault(masterPassword)
  }, [])

  // Step 1 <-> Step 2 of setup: re-wrap ONLY slots.password on an uncommitted vault
  // so the emergency recovery key already shown to the user remains unchanged.
  const rewrapPendingVaultPassword = useCallback(
    async (vault: VaultDocument, recoveryKey: string, newPassword: string) => {
      const extractableKey = await unlockVaultWithRecoveryKey(vault, recoveryKey, {
        extractable: true
      })
      const nextVault = await changeMasterPassword(vault, extractableKey, newPassword)
      const sessionKey = await importNonExtractableVaultKey(extractableKey)
      return { vault: nextVault, vaultKey: sessionKey }
    },
    []
  )

  // Step 2 of setup: commit Vault to IndexedDB ONLY AFTER mandatory recovery key confirmation
  const commitNewVault = useCallback(
    async (vault: VaultDocument, key: CryptoKey) => {
      await noteRepository.saveVaultMeta(vault, { dirty: true })
      setVaultDoc(vault)
      setVaultKey(key)
      // Whoever could not connect, and starts without Google Drive, has no sync that stopped
      if (!googleConnected) forgetSync()
      await loadDecryptedNotes(key)
      scheduleAutoSync()
    },
    [forgetSync, googleConnected, loadDecryptedNotes, scheduleAutoSync, setVaultKey, setVaultDoc]
  )

  const unlockWithPassword = useCallback(
    async (masterPassword: string) => {
      const meta = await noteRepository.getVaultMeta()
      if (!meta) {
        throw new Error(t('この端末にデータがありません。'))
      }
      const key = await unlockVaultWithPassword(meta.vault, masterPassword)
      setVaultDoc(meta.vault)
      setVaultKey(key)
      vaultKeyRef.current = key
      try {
        await loadDecryptedNotes(key)
      } catch {
        showWarning(t('メモを読み込めませんでした'), t('ページを読み込み直してください。'))
      }
      await runPostUnlockTasks(key)
      if (googleConnected && navigator.onLine && !autoSyncPausedRef.current) {
        void syncNow({ silent: true })
      }
    },
    [
      googleConnected,
      loadDecryptedNotes,
      runPostUnlockTasks,
      showWarning,
      syncNow,
      setVaultKey,
      autoSyncPausedRef,
      vaultKeyRef,
      setVaultDoc
    ]
  )

  const verifyRecoveryKeyForReset = useCallback(async (recoveryKey: string) => {
    const meta = await noteRepository.getVaultMeta()
    if (!meta) {
      throw new Error(t('この端末にデータがありません。'))
    }
    const extractableKey = await unlockVaultWithRecoveryKey(meta.vault, recoveryKey, {
      extractable: true
    })
    return { vault: meta.vault, extractableKey }
  }, [])

  const prepareRecoveryReset = useCallback(
    async (vault: VaultDocument, extractableKey: CryptoKey, newPassword: string) => {
      const nextVault = await changeMasterPassword(vault, extractableKey, newPassword)
      const sessionKey = await importNonExtractableVaultKey(extractableKey)
      return { nextVault, sessionKey }
    },
    []
  )

  const commitRecoveryReset = useCallback(
    async (nextVault: VaultDocument, sessionKey: CryptoKey) => {
      await assertVaultVersionUnchanged(nextVault)
      await noteRepository.saveVaultMeta(nextVault, { dirty: true })
      setVaultDoc(nextVault)
      setVaultKey(sessionKey)
      vaultKeyRef.current = sessionKey
      await loadDecryptedNotes(sessionKey)
      await runPostUnlockTasks(sessionKey)
      scheduleAutoSync()
    },
    [
      loadDecryptedNotes,
      runPostUnlockTasks,
      scheduleAutoSync,
      vaultKeyRef,
      setVaultKey,
      setVaultDoc
    ]
  )

  const verifyHandHeldRecoveryKey = useCallback(
    async (recoveryKeyInput: string): Promise<boolean> => {
      if (!vaultDoc) return false
      return await verifyRecoveryKeyAgainstVault(vaultDoc, recoveryKeyInput)
    },
    [vaultDoc]
  )

  const preparePasswordChange = useCallback(
    async (
      currentPassword: string,
      newPassword: string
    ): Promise<{ nextVault: VaultDocument; sessionKey: CryptoKey }> => {
      if (!vaultDoc) throw new Error(t('この端末にデータがありません。'))
      const verifiedKey = await unlockVaultWithPassword(vaultDoc, currentPassword, {
        extractable: true
      })
      const nextVault = await changeMasterPassword(vaultDoc, verifiedKey, newPassword)
      const sessionKey = await importNonExtractableVaultKey(verifiedKey)
      return { nextVault, sessionKey }
    },
    [vaultDoc]
  )

  const commitPasswordChange = useCallback(
    async (nextVault: VaultDocument, sessionKey: CryptoKey): Promise<void> => {
      await assertVaultVersionUnchanged(nextVault)
      await noteRepository.saveVaultMeta(nextVault, { dirty: true })
      setVaultDoc(nextVault)
      setVaultKey(sessionKey)
      vaultKeyRef.current = sessionKey
      await refreshDirtyCount()
      scheduleAutoSync()
    },
    [refreshDirtyCount, scheduleAutoSync, setVaultKey, vaultKeyRef, setVaultDoc]
  )

  const prepareRecoveryRotation = useCallback(
    async (currentPassword: string): Promise<{ nextVault: VaultDocument; recoveryKey: string }> => {
      if (!vaultDoc) throw new Error(t('この端末にデータがありません。'))
      const verifiedKey = await unlockVaultWithPassword(vaultDoc, currentPassword, {
        extractable: true
      })
      const { vault: nextVault, recoveryKey } = await rotateRecoveryKey(vaultDoc, verifiedKey)
      return { nextVault, recoveryKey }
    },
    [vaultDoc]
  )

  const commitRecoveryRotation = useCallback(
    async (nextVault: VaultDocument): Promise<void> => {
      await assertVaultVersionUnchanged(nextVault)
      await noteRepository.saveVaultMeta(nextVault, { dirty: true })
      setVaultDoc(nextVault)
      await refreshDirtyCount()
      scheduleAutoSync()
    },
    [refreshDirtyCount, scheduleAutoSync, setVaultDoc]
  )

  return {
    prepareNewVault,
    rewrapPendingVaultPassword,
    commitNewVault,
    unlockWithPassword,
    verifyRecoveryKeyForReset,
    prepareRecoveryReset,
    commitRecoveryReset,
    verifyHandHeldRecoveryKey,
    preparePasswordChange,
    commitPasswordChange,
    prepareRecoveryRotation,
    commitRecoveryRotation
  }
}
