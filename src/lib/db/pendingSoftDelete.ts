import { decryptNote, encryptNote } from '@/lib/crypto'
import { type createNoteRepository, noteRepository } from './repository'

/**
 * Flushes notes flagged with `pending_soft_delete` while the Vault was locked by
 * decrypting and re-encrypting them with an AAD-authenticated `deleted_at`.
 */
export async function applyPendingSoftDeletes(
  vaultKey: CryptoKey,
  repo: ReturnType<typeof createNoteRepository> = noteRepository,
  now: () => Date = () => new Date()
): Promise<number> {
  const records = await repo.listNotes({ includeDeleted: true })
  const nowIso = now().toISOString()
  let appliedCount = 0

  for (const record of records) {
    if (!record.pending_soft_delete) continue
    try {
      const payload = await decryptNote(vaultKey, record.document)
      const deletedDoc = await encryptNote(record.document.vault_id, vaultKey, record.id, payload, {
        created_at: record.document.created_at,
        updated_at: nowIso,
        deleted_at: nowIso
      })
      await repo.softDeleteNote(record.id, deletedDoc, {
        sync_status: 'synced',
        drive_file_id: null,
        base_md5: null
      })
      appliedCount++
    } catch {
      // Leave pending_soft_delete intact if decryption fails so data is never corrupted
    }
  }

  return appliedCount
}
