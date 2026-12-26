import { t } from '@/i18n'
import { createEncryptedBackup, type EncryptedBackupArchive } from '@/lib/backup'
import {
  type EncryptedNoteDocument,
  type VaultDocument,
  validateEncryptedNoteDocument,
  validateVaultDocument
} from '@/lib/crypto'
import {
  type DriveFileMeta,
  type GoogleDriveClient,
  NOTE_PREFIX,
  NOTE_SUFFIX,
  VAULT_FILENAME
} from '@/lib/sync'

const DOWNLOAD_CONCURRENCY = 6

export interface CloudVaultSummary {
  /** Notes in the cloud, including those in its trash (their state is only known after download) */
  noteCount: number
  /** When any note or the key file last changed on Google Drive */
  lastModifiedAt: string | null
}

export interface CloudVaultBackup {
  archive: EncryptedBackupArchive
  /** Note files that could not be included because they are broken or belong to another vault */
  skippedNotes: number
}

function noteIdOf(file: DriveFileMeta): string | null {
  if (!file.name.startsWith(NOTE_PREFIX) || !file.name.endsWith(NOTE_SUFFIX)) return null
  return file.name.slice(NOTE_PREFIX.length, -NOTE_SUFFIX.length) || null
}

/** One file per note id. When Drive holds duplicates, the newest wins, as in the sync engine. */
function latestNoteFiles(files: DriveFileMeta[]): Map<string, DriveFileMeta> {
  const latest = new Map<string, DriveFileMeta>()
  for (const file of files) {
    const id = noteIdOf(file)
    if (!id) continue
    const prev = latest.get(id)
    if (!prev || Date.parse(file.modifiedTime) > Date.parse(prev.modifiedTime)) {
      latest.set(id, file)
    }
  }
  return latest
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

/** Describes the data on Google Drive from its file list alone (no downloads, no key needed). */
export async function summarizeCloudVault(drive: GoogleDriveClient): Promise<CloudVaultSummary> {
  const files = await drive.listAppDataFiles()
  const notes = latestNoteFiles(files)
  const times = files
    .filter((f) => f.name === VAULT_FILENAME || noteIdOf(f) !== null)
    .map((f) => Date.parse(f.modifiedTime))
    .filter((t) => !Number.isNaN(t))
  return {
    noteCount: notes.size,
    lastModifiedAt: times.length > 0 ? new Date(Math.max(...times)).toISOString() : null
  }
}

/**
 * Packs the encrypted files on Google Drive into a regular .kagero.json backup as they are.
 * Needs no key: whoever restores it unlocks it with that vault's own password or recovery key.
 */
export async function backupCloudVault(
  drive: GoogleDriveClient,
  expectedVaultId: string
): Promise<CloudVaultBackup> {
  const files = await drive.listAppDataFiles()
  const vaultFile = files.find((f) => f.name === VAULT_FILENAME)
  if (!vaultFile) {
    throw new Error(t('Google Driveに暗号鍵のファイルが見つかりませんでした。'))
  }
  const vault = parseJson(await drive.downloadFile(vaultFile.id))
  if (!validateVaultDocument(vault) || (vault as VaultDocument).vault_id !== expectedVaultId) {
    throw new Error(
      t(
        '途中でGoogle Driveのデータが変わったため、バックアップをやめました。もう一度同期して、確かめてください。'
      )
    )
  }

  const queue = Array.from(latestNoteFiles(files))
  const total = queue.length
  const notes: EncryptedNoteDocument[] = []
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [id, file] = next
      // A failed download rejects the whole backup: a silently partial one would be worse than none
      const doc = parseJson(await drive.downloadFile(file.id))
      if (validateEncryptedNoteDocument(doc) && doc.id === id && doc.vault_id === expectedVaultId) {
        notes.push(doc)
      }
    }
  }
  await Promise.all(Array.from({ length: DOWNLOAD_CONCURRENCY }, worker))

  return {
    archive: await createEncryptedBackup(vault, notes),
    skippedNotes: total - notes.length
  }
}
