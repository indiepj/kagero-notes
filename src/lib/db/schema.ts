import Dexie, { type Table } from 'dexie'
import type { EncryptedNoteDocument, VaultDocument } from '@/lib/crypto'

export type SyncStatus = 'synced' | 'dirty' | 'conflict'
/** 'before_delete' is no longer written, but older databases hold it */
export type RevisionReason = 'before_edit' | 'before_remote_update' | 'before_delete'

export interface VaultMetaRecord {
  id: 'primary'
  vault: VaultDocument
  drive_file_id: string | null
  last_synced_md5: string | null
  dirty: boolean
}

export interface StoredNoteRecord {
  id: string
  document: EncryptedNoteDocument
  updated_at: string
  deleted_at: string | null
  drive_file_id: string | null
  base_md5: string | null
  sync_status: SyncStatus
  /** Set when a remote-missing soft-delete occurs while Vault is locked; flushed on unlock. */
  pending_soft_delete?: boolean
  /**
   * Unsynced only because the note was moved in the list; its text equals the synced version.
   * Lets sync take another device's edit without making a conflict copy of the old text.
   */
  moved_only?: boolean
}

export interface NoteRevisionRecord {
  rev_id?: number
  note_id: string
  document: EncryptedNoteDocument
  saved_at: string
  reason: RevisionReason
}

interface AppMetaRecord {
  key: string
  value: string
}

export class KageroNotesDB extends Dexie {
  vault_meta!: Table<VaultMetaRecord, 'primary'>
  notes!: Table<StoredNoteRecord, string>
  note_revisions!: Table<NoteRevisionRecord, number>
  app_meta!: Table<AppMetaRecord, string>

  constructor(name = 'kagero-notes') {
    super(name)
    this.version(1).stores({
      vault_meta: 'id',
      notes: 'id, updated_at, deleted_at, sync_status',
      note_revisions: '++rev_id, note_id, saved_at',
      app_meta: 'key'
    })
  }
}

export const db = new KageroNotesDB()
