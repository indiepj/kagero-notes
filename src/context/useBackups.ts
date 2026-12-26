import { useCallback } from 'react'
import { t } from '@/i18n'
import {
  type BackupCredential,
  type BackupImportSummary,
  buildPlaintextMarkdownZip,
  createEncryptedBackup,
  type EncryptedBackupArchive,
  mergeBackupIntoVault,
  restoreBackupReplace
} from '@/lib/backup'
import { unlockVaultWithPassword, unlockVaultWithRecoveryKey } from '@/lib/crypto'
import { noteRepository } from '@/lib/db'
import type { DriveSync } from './useDriveSync'
import type { VaultCore } from './useVaultCore'

/** Encrypted backups, and the export as plain Markdown */
export function useBackups(
  {
    vaultDoc,
    setVaultDoc,
    vaultKey,
    setVaultKey,
    allNotes,
    setAllNotes,
    refreshDirtyCount,
    loadDecryptedNotes
  }: VaultCore,
  { api: { googleConnected }, forgetSync, scheduleAutoSync }: DriveSync
) {
  const importReplaceBackup = useCallback(
    async (archive: EncryptedBackupArchive) => {
      await restoreBackupReplace(archive)
      setVaultKey(null)
      setAllNotes([])
      setVaultDoc(archive.vault)
      if (!googleConnected) forgetSync()
      await refreshDirtyCount()
    },
    [forgetSync, googleConnected, refreshDirtyCount, setVaultKey, setVaultDoc, setAllNotes]
  )

  const exportEncryptedBackupArchive = useCallback(
    async (includeTrash: boolean): Promise<EncryptedBackupArchive> => {
      const meta = await noteRepository.getVaultMeta()
      if (!meta) throw new Error(t('この端末にデータがありません。'))
      const stored = await noteRepository.listNotes({ includeDeleted: includeTrash })
      return await createEncryptedBackup(
        meta.vault,
        stored.map((s) => s.document)
      )
    },
    []
  )

  const mergeBackupArchive = useCallback(
    async (
      archive: EncryptedBackupArchive,
      foreignCredential?: BackupCredential
    ): Promise<BackupImportSummary> => {
      if (!vaultDoc || !vaultKey)
        throw new Error(t('ロックされています。開いてから、もう一度お試しください。'))

      let backupVaultKey: CryptoKey | undefined
      if (archive.vault.vault_id !== vaultDoc.vault_id) {
        if (!foreignCredential) {
          throw new Error(
            t(
              '別のデータのバックアップです。そのバックアップのマスターパスワードか緊急用リカバリーキーが必要です。'
            )
          )
        }
        backupVaultKey =
          foreignCredential.type === 'password'
            ? await unlockVaultWithPassword(archive.vault, foreignCredential.value)
            : await unlockVaultWithRecoveryKey(archive.vault, foreignCredential.value)
      }

      const summary = await mergeBackupIntoVault(archive, {
        currentVaultId: vaultDoc.vault_id,
        currentVaultKey: vaultKey,
        backupVaultKey
      })

      await loadDecryptedNotes(vaultKey)
      scheduleAutoSync()
      return summary
    },
    [loadDecryptedNotes, scheduleAutoSync, vaultDoc, vaultKey]
  )

  const exportPlaintextZipWithReauth = useCallback(
    async (currentPassword: string, includeTrash: boolean): Promise<Uint8Array<ArrayBuffer>> => {
      if (!vaultDoc) throw new Error(t('この端末にデータがありません。'))
      await unlockVaultWithPassword(vaultDoc, currentPassword)
      const targets = includeTrash ? allNotes : allNotes.filter((n) => n.deleted_at === null)
      return buildPlaintextMarkdownZip(targets)
    },
    [allNotes, vaultDoc]
  )

  return {
    importReplaceBackup,
    exportEncryptedBackupArchive,
    mergeBackupArchive,
    exportPlaintextZipWithReauth
  }
}
