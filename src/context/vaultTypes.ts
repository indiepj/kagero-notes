import type { BackupCredential, BackupImportSummary, EncryptedBackupArchive } from '@/lib/backup'
import type { CloudVaultBackup, CloudVaultSummary } from '@/lib/cloudVault'
import type { CreatedVault, NotePayload, VaultDocument } from '@/lib/crypto'
import type { NoteRevisionRecord } from '@/lib/db'
import type { DecryptedNote } from '@/lib/decryptedNote'
import type { DriveRevisionMeta, SyncSuccessResult, VaultMismatchResult } from '@/lib/sync'

export interface DecryptedRevision {
  rev_id: number
  saved_at: string
  reason: NoteRevisionRecord['reason']
  payload: NotePayload
}

export type CloudSyncState = 'idle' | 'syncing' | 'reauth_required' | 'error' | 'vault_mismatch'

export type SyncNowOutcome =
  | SyncSuccessResult
  | VaultMismatchResult
  | { status: 'busy' }
  | { status: 'offline' | 'reauth_required' | 'error'; error: string }

export interface VaultContextValue {
  isBooting: boolean
  hasVault: boolean
  vaultDoc: VaultDocument | null
  isUnlocked: boolean
  notes: DecryptedNote[]
  trashedNotes: DecryptedNote[]
  dirtyCount: number
  storagePersisted: boolean | null

  // Sync with Google Drive (useDriveSync)
  isOnline: boolean
  googleConnected: boolean
  googleAccountEmail: string | null
  cloudSyncState: CloudSyncState
  lastSyncAt: string | null
  syncError: string | null
  vaultMismatch: VaultMismatchResult | null
  connectGoogleDrive: () => void
  disconnectGoogle: () => Promise<void>
  syncNow: (options?: { silent?: boolean }) => Promise<SyncNowOutcome>
  adoptCloudVault: () => Promise<void>
  inspectCloudVault: () => Promise<CloudVaultSummary>
  exportCloudVaultBackup: (expectedRemoteVaultId: string) => Promise<CloudVaultBackup>
  overwriteCloudVaultWithLocal: (expectedRemoteVaultId: string) => Promise<void>
  listDriveVaultRevisions: () => Promise<DriveRevisionMeta[]>
  restoreDriveVaultRevision: (revisionId: string) => Promise<void>

  // Setting up, unlocking and changing keys (useVaultKeys)
  prepareNewVault: (masterPassword: string) => Promise<{
    vault: VaultDocument
    vaultKey: CryptoKey
    recoveryKey: string
  }>
  rewrapPendingVaultPassword: (
    vault: VaultDocument,
    recoveryKey: string,
    newPassword: string
  ) => Promise<{ vault: VaultDocument; vaultKey: CryptoKey }>
  commitNewVault: (vault: VaultDocument, vaultKey: CryptoKey) => Promise<void>
  importReplaceBackup: (archive: EncryptedBackupArchive) => Promise<void>
  unlockWithPassword: (masterPassword: string) => Promise<void>
  verifyRecoveryKeyForReset: (recoveryKey: string) => Promise<{
    vault: VaultDocument
    extractableKey: CryptoKey
  }>
  prepareRecoveryReset: (
    vault: VaultDocument,
    extractableKey: CryptoKey,
    newPassword: string
  ) => Promise<{ nextVault: VaultDocument; sessionKey: CryptoKey }>
  commitRecoveryReset: (nextVault: VaultDocument, sessionKey: CryptoKey) => Promise<void>
  lockVault: () => void
  resetLocalDeviceData: () => Promise<void>
  saveNote: (input: {
    id?: string
    title: string
    content: string
    pinned?: boolean
    skipSnapshot?: boolean
  }) => Promise<DecryptedNote>
  /** Put a note at the given place (0 = top) of the active list */
  moveNote: (noteId: string, toIndex: number) => Promise<void>
  softDeleteNote: (noteId: string) => Promise<void>
  restoreNote: (noteId: string) => Promise<void>
  permanentlyDeleteNote: (noteId: string) => Promise<void>
  loadNoteRevisions: (noteId: string) => Promise<DecryptedRevision[]>
  restoreFromRevision: (noteId: string, revisionPayload: NotePayload) => Promise<DecryptedNote>
  verifyHandHeldRecoveryKey: (recoveryKeyInput: string) => Promise<boolean>
  preparePasswordChange: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ nextVault: VaultDocument; sessionKey: CryptoKey }>
  commitPasswordChange: (nextVault: VaultDocument, sessionKey: CryptoKey) => Promise<void>
  prepareRecoveryRotation: (
    currentPassword: string
  ) => Promise<{ nextVault: VaultDocument; recoveryKey: string }>
  commitRecoveryRotation: (nextVault: VaultDocument) => Promise<void>
  /** A new key, not only a new password: see lib/rekey.ts */
  prepareRekey: (currentPassword: string, newPassword: string) => Promise<CreatedVault>
  commitRekey: (next: { vault: VaultDocument; vaultKey: CryptoKey }) => Promise<number>
  exportEncryptedBackupArchive: (includeTrash: boolean) => Promise<EncryptedBackupArchive>
  mergeBackupArchive: (
    archive: EncryptedBackupArchive,
    foreignCredential?: BackupCredential
  ) => Promise<BackupImportSummary>
  exportPlaintextZipWithReauth: (
    currentPassword: string,
    includeTrash: boolean
  ) => Promise<Uint8Array<ArrayBuffer>>
}
