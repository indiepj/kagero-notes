import { t } from '@/i18n'
import {
  decryptNote,
  type EncryptedNoteDocument,
  encryptNote,
  type NotePayload,
  sha256Hex,
  unlockVaultWithPassword,
  unlockVaultWithRecoveryKey,
  type VaultDocument,
  validateEncryptedNoteDocument,
  validateVaultDocument
} from '@/lib/crypto'
import { type createNoteRepository, noteRepository as defaultRepo } from '@/lib/db'
import { orderOf } from '@/lib/noteOrder'

export const BACKUP_FORMAT_VERSION = 1 as const

export interface EncryptedBackupArchive {
  format_version: typeof BACKUP_FORMAT_VERSION
  exported_at: string
  vault: VaultDocument
  notes: EncryptedNoteDocument[]
  integrity_sha256: string
}

export type BackupCredential =
  { type: 'password'; value: string } | { type: 'recovery'; value: string }

export interface BackupDryRunResult {
  ok: boolean
  vaultId: string
  exportedAt: string
  totalNotes: number
  decryptedCount: number
  failedNoteIds: string[]
  error?: string
}

export interface BackupImportSummary {
  added: number
  restored: number
  skipped: number
  conflictCopies: number
  failed: number
}

function canonicalPayloadForHash(
  archive: Omit<EncryptedBackupArchive, 'integrity_sha256'>
): string {
  return JSON.stringify({
    format_version: archive.format_version,
    exported_at: archive.exported_at,
    vault: archive.vault,
    notes: archive.notes
  })
}

export async function createEncryptedBackup(
  vault: VaultDocument,
  notes: EncryptedNoteDocument[],
  exportedAt = new Date().toISOString()
): Promise<EncryptedBackupArchive> {
  const sortedNotes = [...notes].sort((a, b) => a.id.localeCompare(b.id))
  const unsigned = {
    format_version: BACKUP_FORMAT_VERSION,
    exported_at: exportedAt,
    vault,
    notes: sortedNotes
  }
  const integrity_sha256 = await sha256Hex(canonicalPayloadForHash(unsigned))

  return {
    ...unsigned,
    integrity_sha256
  }
}

export async function parseAndVerifyBackupArchive(
  rawJson: string
): Promise<EncryptedBackupArchive> {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch {
    throw new Error(t('Kageroのバックアップファイルではないか、壊れています。'))
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error(t('Kageroのバックアップファイルではないか、壊れています。'))
  }

  const obj = parsed as Record<string, unknown>
  if (obj.format_version !== BACKUP_FORMAT_VERSION) {
    throw new Error(
      t('このバージョンのKageroでは読めない形式です（形式{0}）。', String(obj.format_version))
    )
  }
  if (typeof obj.exported_at !== 'string' || typeof obj.integrity_sha256 !== 'string') {
    throw new Error(t('バックアップファイルの一部が欠けています。'))
  }
  if (!validateVaultDocument(obj.vault)) {
    throw new Error(t('バックアップの中の暗号鍵のファイルが壊れています。'))
  }
  if (!Array.isArray(obj.notes) || !obj.notes.every((n) => validateEncryptedNoteDocument(n))) {
    throw new Error(t('バックアップの中に、形式のおかしいメモがあります。'))
  }

  const expectedHash = await sha256Hex(
    canonicalPayloadForHash({
      format_version: BACKUP_FORMAT_VERSION,
      exported_at: obj.exported_at,
      vault: obj.vault,
      notes: obj.notes
    })
  )

  if (expectedHash !== obj.integrity_sha256) {
    throw new Error(t('ファイルが壊れているか、中身が書き換えられています。'))
  }

  return {
    format_version: BACKUP_FORMAT_VERSION,
    exported_at: obj.exported_at,
    vault: obj.vault,
    notes: obj.notes,
    integrity_sha256: obj.integrity_sha256
  }
}

/**
 * Non-destructive dry-run verification: checks SHA-256 integrity, unwraps Vault Key
 * with the provided credential, and attempts to decrypt every note in memory.
 */
export async function dryRunVerifyBackup(
  archive: EncryptedBackupArchive,
  credential: BackupCredential
): Promise<BackupDryRunResult> {
  let vaultKey: CryptoKey
  try {
    vaultKey =
      credential.type === 'password'
        ? await unlockVaultWithPassword(archive.vault, credential.value)
        : await unlockVaultWithRecoveryKey(archive.vault, credential.value)
  } catch (err) {
    return {
      ok: false,
      vaultId: archive.vault.vault_id,
      exportedAt: archive.exported_at,
      totalNotes: archive.notes.length,
      decryptedCount: 0,
      failedNoteIds: archive.notes.map((n) => n.id),
      error:
        credential.type === 'password'
          ? t('マスターパスワードが違うようです。')
          : err instanceof Error
            ? err.message
            : t('緊急用リカバリーキーが違うようです。')
    }
  }

  let decryptedCount = 0
  const failedNoteIds: string[] = []

  for (const note of archive.notes) {
    try {
      await decryptNote(vaultKey, note)
      decryptedCount++
    } catch {
      failedNoteIds.push(note.id)
    }
  }

  return {
    ok: failedNoteIds.length === 0,
    vaultId: archive.vault.vault_id,
    exportedAt: archive.exported_at,
    totalNotes: archive.notes.length,
    decryptedCount,
    failedNoteIds,
    error:
      failedNoteIds.length > 0
        ? t('{0}件のメモを開けませんでした。', failedNoteIds.length)
        : undefined
  }
}

/**
 * Full restore into an empty/reset device. Replaces local Vault and all local notes.
 */
export async function restoreBackupReplace(
  archive: EncryptedBackupArchive,
  repo: ReturnType<typeof createNoteRepository> = defaultRepo
): Promise<void> {
  await repo.replaceAllData(archive.vault, archive.notes)
}

function formatConflictStamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * Non-destructive merge import into an already-unlocked Vault.
 * - Never silently overwrites existing notes with different content; creates a Conflict Copy instead.
 * - Supports importing backups from either the same Vault or a different Vault (when backupVaultKey is supplied).
 */
export async function mergeBackupIntoVault(
  archive: EncryptedBackupArchive,
  options: {
    currentVaultId: string
    currentVaultKey: CryptoKey
    backupVaultKey?: CryptoKey
    repo?: ReturnType<typeof createNoteRepository>
  }
): Promise<BackupImportSummary> {
  const repo = options.repo ?? defaultRepo
  const isSameVault = archive.vault.vault_id === options.currentVaultId
  const sourceKey = isSameVault ? options.currentVaultKey : options.backupVaultKey

  if (!sourceKey) {
    throw new Error(
      t(
        '別のデータのバックアップです。そのバックアップのマスターパスワードか緊急用リカバリーキーが必要です。'
      )
    )
  }

  const summary: BackupImportSummary = {
    added: 0,
    restored: 0,
    skipped: 0,
    conflictCopies: 0,
    failed: 0
  }

  const stamp = formatConflictStamp()

  for (const incomingDoc of archive.notes) {
    let incomingPayload: NotePayload
    try {
      incomingPayload = await decryptNote(sourceKey, incomingDoc)
    } catch {
      summary.failed++
      continue
    }

    const existing = await repo.getNote(incomingDoc.id)

    if (!existing) {
      const docToStore = isSameVault
        ? incomingDoc
        : await encryptNote(
            options.currentVaultId,
            options.currentVaultKey,
            incomingDoc.id,
            incomingPayload,
            {
              created_at: incomingDoc.created_at,
              updated_at: incomingDoc.updated_at,
              deleted_at: incomingDoc.deleted_at
            }
          )

      await repo.saveNote(docToStore, { sync_status: 'dirty' })
      summary.added++
      continue
    }

    // Note ID exists locally -> compare decrypted payload
    let existingPayload: NotePayload | null
    try {
      existingPayload = await decryptNote(options.currentVaultKey, existing.document)
    } catch {
      existingPayload = null
    }

    if (
      existingPayload &&
      existingPayload.title === incomingPayload.title &&
      existingPayload.content === incomingPayload.content &&
      Boolean(existingPayload.pinned) === Boolean(incomingPayload.pinned)
    ) {
      // If locally trashed but active in backup, restore from trash instead of skipping
      if (existing.deleted_at !== null && incomingDoc.deleted_at === null) {
        const nowIso = new Date().toISOString()
        const restoredDoc = await encryptNote(
          options.currentVaultId,
          options.currentVaultKey,
          existing.id,
          existingPayload,
          {
            created_at: existing.document.created_at,
            updated_at: nowIso,
            deleted_at: null
          }
        )
        await repo.restoreNote(existing.id, restoredDoc)
        summary.restored++
      } else {
        summary.skipped++
      }
      continue
    }

    // Content differs -> NEVER overwrite silently; create a Conflict Copy
    const conflictId = globalThis.crypto.randomUUID()
    const conflictDoc = await encryptNote(
      options.currentVaultId,
      options.currentVaultKey,
      conflictId,
      {
        title: `[復元競合 ${stamp}] ${incomingPayload.title || '無題'}`,
        content: incomingPayload.content,
        pinned: incomingPayload.pinned,
        order:
          orderOf({ order: existingPayload?.order, created_at: existing.document.created_at }) - 1
      },
      {
        created_at: incomingDoc.created_at,
        updated_at: new Date().toISOString(),
        deleted_at: null
      }
    )

    await repo.saveNote(conflictDoc, { sync_status: 'dirty' })
    summary.conflictCopies++
  }

  return summary
}
