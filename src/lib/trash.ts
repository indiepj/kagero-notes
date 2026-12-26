import { decryptNote, NOTE_SCHEMA_VERSION } from '@/lib/crypto'
import { type createNoteRepository, noteRepository as defaultRepo } from '@/lib/db'

type Repository = ReturnType<typeof createNoteRepository>
type StoredNote = Awaited<ReturnType<Repository['listNotes']>>[number]

export const TRASH_KEPT_DAYS = 30
export const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Notes that have been in the trash for longer than it keeps them. Only those whose deletion date
 * is part of what was encrypted: a date changed by someone else must not get a note deleted.
 */
export async function findExpiredTrash(
  repo: Repository,
  vaultKey: CryptoKey,
  now: Date
): Promise<StoredNote[]> {
  const cutoffMs = now.getTime() - TRASH_KEPT_DAYS * DAY_MS
  const expired: StoredNote[] = []
  for (const note of await repo.listNotes({ includeDeleted: true })) {
    if (!note.deleted_at) continue
    const deletedMs = new Date(note.deleted_at).getTime()
    if (Number.isNaN(deletedMs) || deletedMs >= cutoffMs) continue
    if (note.document.schema_version !== NOTE_SCHEMA_VERSION) continue
    if (note.document.deleted_at !== note.deleted_at) continue
    try {
      await decryptNote(vaultKey, note.document)
    } catch {
      continue
    }
    expired.push(note)
  }
  return expired
}

/**
 * Deletes them from this device, with or without sync. The copy on Google Drive goes at the next
 * sync, but only if it is still the one this device knew: a note restored or edited on another
 * device in the meantime comes back instead.
 */
export async function purgeExpiredTrash(
  vaultKey: CryptoKey,
  { repo = defaultRepo, now = new Date() }: { repo?: Repository; now?: Date } = {}
): Promise<number> {
  let purged = 0
  for (const note of await findExpiredTrash(repo, vaultKey, now)) {
    if (note.sync_status === 'conflict') continue
    if (note.drive_file_id) {
      await repo.queuePendingRemoteDelete(note.id, note.drive_file_id, note.base_md5)
    }
    await repo.permanentlyDeleteNote(note.id)
    purged++
  }
  return purged
}
