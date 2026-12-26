import { t } from '@/i18n'
import type { EncryptedNoteDocument, VaultDocument } from '@/lib/crypto'
import {
  db as defaultDb,
  type KageroNotesDB,
  type NoteRevisionRecord,
  type RevisionReason,
  type StoredNoteRecord,
  type VaultMetaRecord
} from './schema'

const MAX_REVISIONS_PER_NOTE = 20
const PENDING_REMOTE_DELETES_KEY = 'pending_remote_deletes'

interface PendingRemoteDelete {
  noteId: string
  driveFileId: string | null
  queuedAt: string
  /** Delete it only while Google Drive still has this version. Absent: delete it whatever it is */
  onlyIfMd5?: string | null
}

/** Another key may have taken over since the note was read, in this tab or in another */
export class OtherVaultError extends Error {
  constructor() {
    super(
      t(
        'Kageroを開いている別のタブで、暗号鍵が作り直されました。書いた内容をほかの場所にコピーしてから、ページを読み込み直してください。'
      )
    )
    this.name = 'OtherVaultError'
  }
}

export function createNoteRepository(database: KageroNotesDB = defaultDb) {
  /** Within a transaction: a note under an old key must not get in among those under the new one */
  const assertThisVault = async (document: EncryptedNoteDocument): Promise<void> => {
    const meta = await database.vault_meta.get('primary')
    if (meta && meta.vault.vault_id !== document.vault_id) throw new OtherVaultError()
  }

  const writeNote = async <T>(write: () => Promise<T>): Promise<T> =>
    await database.transaction(
      'rw',
      database.vault_meta,
      database.notes,
      database.note_revisions,
      write
    )

  const getVaultMeta = async (): Promise<VaultMetaRecord | undefined> => {
    return await database.vault_meta.get('primary')
  }

  const hasVault = async (): Promise<boolean> => {
    const meta = await database.vault_meta.get('primary')
    return meta !== undefined
  }

  const saveVaultMeta = async (
    vault: VaultDocument,
    options?: {
      drive_file_id?: string | null
      last_synced_md5?: string | null
      dirty?: boolean
    }
  ): Promise<VaultMetaRecord> => {
    const existing = await database.vault_meta.get('primary')
    const record: VaultMetaRecord = {
      id: 'primary',
      vault,
      drive_file_id: options?.drive_file_id ?? existing?.drive_file_id ?? null,
      last_synced_md5: options?.last_synced_md5 ?? existing?.last_synced_md5 ?? null,
      dirty: options?.dirty ?? true
    }
    await database.vault_meta.put(record)
    return record
  }

  const listNotes = async (options?: { includeDeleted?: boolean }): Promise<StoredNoteRecord[]> => {
    const all = await database.notes.toArray()
    if (options?.includeDeleted) {
      return all
    }
    return all.filter((n) => n.deleted_at === null)
  }

  const getNote = async (noteId: string): Promise<StoredNoteRecord | undefined> => {
    return await database.notes.get(noteId)
  }

  const pruneRevisions = async (noteId: string): Promise<void> => {
    const revisions = await database.note_revisions
      .where('note_id')
      .equals(noteId)
      .sortBy('saved_at')

    if (revisions.length > MAX_REVISIONS_PER_NOTE) {
      const toDelete = revisions
        .slice(0, revisions.length - MAX_REVISIONS_PER_NOTE)
        .map((r) => r.rev_id)
        .filter((id): id is number => id !== undefined)

      if (toDelete.length > 0) {
        await database.note_revisions.bulkDelete(toDelete)
      }
    }
  }

  const saveNote = async (
    document: EncryptedNoteDocument,
    options?: {
      snapshotReason?: RevisionReason
      skipSnapshot?: boolean
      sync_status?: StoredNoteRecord['sync_status']
      drive_file_id?: string | null
      base_md5?: string | null
    }
  ): Promise<StoredNoteRecord> => {
    return await writeNote(async () => {
      await assertThisVault(document)
      const existing = await database.notes.get(document.id)

      if (existing && !options?.skipSnapshot) {
        await database.note_revisions.add({
          note_id: document.id,
          document: existing.document,
          saved_at: new Date().toISOString(),
          reason: options?.snapshotReason ?? 'before_edit'
        })
        await pruneRevisions(document.id)
      }

      const record: StoredNoteRecord = {
        id: document.id,
        document,
        updated_at: document.updated_at,
        deleted_at: document.deleted_at,
        drive_file_id:
          options?.drive_file_id !== undefined
            ? options.drive_file_id
            : (existing?.drive_file_id ?? null),
        base_md5: options?.base_md5 !== undefined ? options.base_md5 : (existing?.base_md5 ?? null),
        sync_status: options?.sync_status ?? 'dirty'
      }

      await database.notes.put(record)
      return record
    })
  }

  /**
   * Stores a note whose position in the list changed and nothing else. Returns null, writing
   * nothing, when the note was saved since `expected` was read: the caller must start again
   * from the newer text.
   */
  const saveNotePosition = async (
    document: EncryptedNoteDocument,
    expected: EncryptedNoteDocument
  ): Promise<StoredNoteRecord | null> => {
    return await writeNote(async () => {
      await assertThisVault(document)
      const existing = await database.notes.get(document.id)
      if (
        !existing ||
        existing.document.payload.iv !== expected.payload.iv ||
        existing.document.payload.ciphertext !== expected.payload.ciphertext
      ) {
        return null
      }
      const record: StoredNoteRecord = {
        ...existing,
        document,
        sync_status: existing.sync_status === 'conflict' ? 'conflict' : 'dirty',
        moved_only: existing.sync_status === 'synced' || existing.moved_only === true
      }
      await database.notes.put(record)
      return record
    })
  }

  /**
   * Atomically writes a sync result inside a Dexie transaction, checking whether the local
   * record changed since `expectedSnapshot`. If local changed during an in-flight network
   * operation, preserves the newer local document & keeps `sync_status: 'dirty'`, updating
   * only `drive_file_id` and `base_md5`.
   */
  const applySyncWrite = async (
    document: EncryptedNoteDocument,
    options: {
      mode: 'upload' | 'download'
      expectedSnapshot: EncryptedNoteDocument | null
      snapshotReason?: RevisionReason
      skipSnapshot?: boolean
      sync_status: StoredNoteRecord['sync_status']
      drive_file_id: string | null
      base_md5: string | null
    }
  ): Promise<{ applied: boolean; record: StoredNoteRecord | null }> => {
    return await writeNote(async () => {
      await assertThisVault(document)
      const current = await database.notes.get(document.id)
      const expected = options.expectedSnapshot

      const buildPreserved = (existing: StoredNoteRecord): StoredNoteRecord =>
        options.mode === 'upload'
          ? {
              ...existing,
              drive_file_id: options.drive_file_id ?? existing.drive_file_id,
              base_md5: options.base_md5 ?? existing.base_md5,
              sync_status: 'dirty'
            }
          : {
              ...existing,
              sync_status: 'dirty'
            }

      if (expected === null) {
        if (current) {
          const preserved = buildPreserved(current)
          await database.notes.put(preserved)
          return { applied: false, record: preserved }
        }
      } else {
        if (!current) {
          return { applied: false, record: null }
        }
        const unchanged =
          current.document.updated_at === expected.updated_at &&
          current.document.deleted_at === expected.deleted_at &&
          current.document.payload.iv === expected.payload.iv &&
          current.document.payload.ciphertext === expected.payload.ciphertext

        if (!unchanged) {
          const preserved = buildPreserved(current)
          await database.notes.put(preserved)
          return { applied: false, record: preserved }
        }
      }

      if (current && !options.skipSnapshot) {
        await database.note_revisions.add({
          note_id: document.id,
          document: current.document,
          saved_at: new Date().toISOString(),
          reason: options.snapshotReason ?? 'before_edit'
        })
        await pruneRevisions(document.id)
      }

      const record: StoredNoteRecord = {
        id: document.id,
        document,
        updated_at: document.updated_at,
        deleted_at: document.deleted_at,
        drive_file_id: options.drive_file_id,
        base_md5: options.base_md5,
        sync_status: options.sync_status
      }

      await database.notes.put(record)
      return { applied: true, record }
    })
  }

  const softDeleteNote = async (
    noteId: string,
    updatedDocument: EncryptedNoteDocument,
    options?: {
      expectedSnapshot?: EncryptedNoteDocument
      sync_status?: StoredNoteRecord['sync_status']
      drive_file_id?: string | null
      base_md5?: string | null
    }
  ): Promise<StoredNoteRecord | null> => {
    if (updatedDocument.deleted_at === null) {
      throw new Error('softDeleteNote requires updatedDocument with a non-null deleted_at')
    }
    return await writeNote(async () => {
      await assertThisVault(updatedDocument)
      const existing = await database.notes.get(noteId)
      if (!existing) return null

      if (options?.expectedSnapshot) {
        const expected = options.expectedSnapshot
        const unchanged =
          existing.document.updated_at === expected.updated_at &&
          existing.document.deleted_at === expected.deleted_at &&
          existing.document.payload.iv === expected.payload.iv &&
          existing.document.payload.ciphertext === expected.payload.ciphertext
        if (!unchanged) {
          await database.notes.put({
            ...existing,
            pending_soft_delete: false,
            sync_status: 'dirty'
          })
          return null
        }
      }

      // No history entry: the text stays in the note itself, in the trash
      const updated: StoredNoteRecord = {
        ...existing,
        document: updatedDocument,
        deleted_at: updatedDocument.deleted_at,
        updated_at: updatedDocument.updated_at,
        pending_soft_delete: false,
        moved_only: false,
        drive_file_id:
          options?.drive_file_id !== undefined ? options.drive_file_id : existing.drive_file_id,
        base_md5: options?.base_md5 !== undefined ? options.base_md5 : existing.base_md5,
        sync_status: options?.sync_status ?? 'dirty'
      }

      await database.notes.put(updated)
      return updated
    })
  }

  /**
   * Marks a note for deferred soft-delete when the Vault is locked (no vaultKey available
   * to re-encrypt v2 AAD). Keeps both `document.deleted_at` and `record.deleted_at` untouched
   * until unlock flushes the flag via `applyPendingSoftDeletes`.
   */
  const markPendingSoftDelete = async (
    noteId: string,
    options?: {
      expectedSnapshot?: EncryptedNoteDocument
      drive_file_id?: string | null
      base_md5?: string | null
    }
  ): Promise<StoredNoteRecord | null> => {
    return await database.transaction('rw', database.notes, async () => {
      const existing = await database.notes.get(noteId)
      if (!existing) return null
      if (options?.expectedSnapshot) {
        const expected = options.expectedSnapshot
        const unchanged =
          existing.document.updated_at === expected.updated_at &&
          existing.document.deleted_at === expected.deleted_at &&
          existing.document.payload.iv === expected.payload.iv &&
          existing.document.payload.ciphertext === expected.payload.ciphertext
        if (!unchanged) {
          await database.notes.put({
            ...existing,
            pending_soft_delete: false,
            sync_status: 'dirty'
          })
          return null
        }
      }
      const updated: StoredNoteRecord = {
        ...existing,
        pending_soft_delete: true,
        drive_file_id:
          options?.drive_file_id !== undefined ? options.drive_file_id : existing.drive_file_id,
        base_md5: options?.base_md5 !== undefined ? options.base_md5 : existing.base_md5
      }
      await database.notes.put(updated)
      return updated
    })
  }

  const restoreNote = async (
    noteId: string,
    updatedDocument: EncryptedNoteDocument
  ): Promise<StoredNoteRecord | null> => {
    if (updatedDocument.deleted_at !== null) {
      throw new Error('restoreNote requires updatedDocument with deleted_at === null')
    }
    return await writeNote(async () => {
      await assertThisVault(updatedDocument)
      const existing = await database.notes.get(noteId)
      if (!existing) return null

      const updated: StoredNoteRecord = {
        ...existing,
        document: updatedDocument,
        deleted_at: null,
        updated_at: updatedDocument.updated_at,
        pending_soft_delete: false,
        moved_only: false,
        sync_status: 'dirty'
      }

      await database.notes.put(updated)
      return updated
    })
  }

  const permanentlyDeleteNote = async (noteId: string): Promise<void> => {
    await database.transaction('rw', database.notes, database.note_revisions, async () => {
      await database.notes.delete(noteId)
      await database.note_revisions.where('note_id').equals(noteId).delete()
    })
  }

  const listRevisions = async (noteId: string): Promise<NoteRevisionRecord[]> => {
    const revisions = await database.note_revisions
      .where('note_id')
      .equals(noteId)
      .sortBy('saved_at')
    return revisions.reverse()
  }

  const countDirtyItems = async (): Promise<number> => {
    const [vaultMeta, dirtyNotes] = await Promise.all([
      database.vault_meta.get('primary'),
      database.notes.where('sync_status').anyOf(['dirty', 'conflict']).count()
    ])
    return dirtyNotes + (vaultMeta?.dirty ? 1 : 0)
  }

  const getAppMeta = async (key: string): Promise<string | null> => {
    const record = await database.app_meta.get(key)
    return record?.value ?? null
  }

  const setAppMeta = async (key: string, value: string): Promise<void> => {
    await database.app_meta.put({ key, value })
  }

  const listPendingRemoteDeletes = async (): Promise<PendingRemoteDelete[]> => {
    const raw = await getAppMeta(PENDING_REMOTE_DELETES_KEY)
    if (!raw) return []
    try {
      const parsed = JSON.parse(raw) as PendingRemoteDelete[]
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }

  const queuePendingRemoteDelete = async (
    noteId: string,
    driveFileId: string | null,
    onlyIfMd5?: string | null
  ): Promise<void> => {
    const current = await listPendingRemoteDeletes()
    const filtered = current.filter((item) => item.noteId !== noteId)
    filtered.push({
      noteId,
      driveFileId,
      queuedAt: new Date().toISOString(),
      ...(onlyIfMd5 === undefined ? {} : { onlyIfMd5 })
    })
    await setAppMeta(PENDING_REMOTE_DELETES_KEY, JSON.stringify(filtered))
  }

  const removePendingRemoteDelete = async (noteId: string): Promise<void> => {
    const current = await listPendingRemoteDeletes()
    const next = current.filter((item) => item.noteId !== noteId)
    await setAppMeta(PENDING_REMOTE_DELETES_KEY, JSON.stringify(next))
  }

  const clearAllData = async (): Promise<void> => {
    await database.transaction(
      'rw',
      database.vault_meta,
      database.notes,
      database.note_revisions,
      database.app_meta,
      async () => {
        await Promise.all([
          database.vault_meta.clear(),
          database.notes.clear(),
          database.note_revisions.clear(),
          database.app_meta.clear()
        ])
      }
    )
  }

  /**
   * Atomically clears all local tables and writes the replacement Vault + notes
   * inside a single Dexie transaction so partial failures roll back completely.
   */
  const replaceAllData = async (
    vault: VaultDocument,
    notes: EncryptedNoteDocument[],
    revisions: NoteRevisionRecord[] = []
  ): Promise<void> => {
    await database.transaction(
      'rw',
      database.vault_meta,
      database.notes,
      database.note_revisions,
      database.app_meta,
      async () => {
        await Promise.all([
          database.vault_meta.clear(),
          database.notes.clear(),
          database.note_revisions.clear(),
          database.app_meta.clear()
        ])

        await database.vault_meta.put({
          id: 'primary',
          vault,
          drive_file_id: null,
          last_synced_md5: null,
          dirty: true
        })

        for (const document of notes) {
          const record: StoredNoteRecord = {
            id: document.id,
            document,
            updated_at: document.updated_at,
            deleted_at: document.deleted_at,
            drive_file_id: null,
            base_md5: null,
            sync_status: 'dirty'
          }
          await database.notes.put(record)
        }
        await database.note_revisions.bulkAdd(revisions)
      }
    )
  }

  const listAllRevisions = async (): Promise<NoteRevisionRecord[]> =>
    await database.note_revisions.orderBy('rev_id').toArray()

  /** replaceAllData, unless a note was saved since `expected` was read. Then false, writing nothing */
  const replaceIfUnchanged = async (
    expected: EncryptedNoteDocument[],
    next: {
      vault: VaultDocument
      notes: EncryptedNoteDocument[]
      revisions: NoteRevisionRecord[]
    }
  ): Promise<boolean> => {
    const versions = new Map(expected.map((document) => [document.id, document.payload.iv]))
    return await database.transaction(
      'rw',
      database.vault_meta,
      database.notes,
      database.note_revisions,
      database.app_meta,
      async () => {
        const current = await database.notes.toArray()
        const unchanged =
          current.length === versions.size &&
          current.every(({ id, document }) => versions.get(id) === document.payload.iv)
        if (!unchanged) return false
        await replaceAllData(next.vault, next.notes, next.revisions)
        return true
      }
    )
  }

  return {
    getVaultMeta,
    hasVault,
    saveVaultMeta,
    listNotes,
    getNote,
    saveNote,
    applySyncWrite,
    saveNotePosition,
    softDeleteNote,
    markPendingSoftDelete,
    restoreNote,
    permanentlyDeleteNote,
    listRevisions,
    listAllRevisions,
    replaceIfUnchanged,
    countDirtyItems,
    getAppMeta,
    setAppMeta,
    listPendingRemoteDeletes,
    queuePendingRemoteDelete,
    removePendingRemoteDelete,
    clearAllData,
    replaceAllData
  }
}

export const noteRepository = createNoteRepository()
