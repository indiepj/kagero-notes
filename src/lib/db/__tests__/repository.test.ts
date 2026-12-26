import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { type Argon2idParams, createVault, encryptNote } from '@/lib/crypto'
import { createNoteRepository, db, KageroNotesDB } from '../index'

const FAST_KDF: Argon2idParams = {
  memoryKib: 1024,
  iterations: 1,
  parallelism: 1
}

describe('noteRepository (IndexedDB)', () => {
  let testDb: KageroNotesDB
  let repo: ReturnType<typeof createNoteRepository>

  beforeEach(() => {
    testDb = new KageroNotesDB(`KageroNotesTest_${crypto.randomUUID()}`)
    repo = createNoteRepository(testDb)
  })

  afterEach(async () => {
    await testDb.delete()
  })

  it('uses kagero-notes as the default IndexedDB name', () => {
    expect(db.name).toBe('kagero-notes')
  })

  it('stores vault metadata and encrypted notes without plaintext and tracks dirty count', async () => {
    expect(await repo.hasVault()).toBe(false)

    const { vault, vaultKey } = await createVault('StrongPass!1234', FAST_KDF)
    await repo.saveVaultMeta(vault, { dirty: true })

    expect(await repo.hasVault()).toBe(true)
    expect(await repo.countDirtyItems()).toBe(1)

    const encrypted = await encryptNote(vault.vault_id, vaultKey, 'note-1', {
      title: 'Top Secret Title',
      content: 'Super Secret Body'
    })
    await repo.saveNote(encrypted)

    const stored = await repo.getNote('note-1')
    expect(stored).toBeDefined()
    expect(stored?.sync_status).toBe('dirty')
    expect(await repo.countDirtyItems()).toBe(2)

    // Verify no plaintext leaks into stored JSON
    const serialized = JSON.stringify(stored)
    expect(serialized).not.toContain('Top Secret Title')
    expect(serialized).not.toContain('Super Secret Body')
  })

  it('creates revision snapshots on update and enforces 20-revision cap per note', async () => {
    const { vault, vaultKey } = await createVault('StrongPass!1234', FAST_KDF)

    for (let i = 0; i < 25; i++) {
      const doc = await encryptNote(vault.vault_id, vaultKey, 'note-rev', {
        title: `Title v${i}`,
        content: `Body v${i}`
      })
      await repo.saveNote(doc)
    }

    const revisions = await repo.listRevisions('note-rev')
    // 25 saves -> 24 previous snapshots, capped at 20
    expect(revisions).toHaveLength(20)
    expect(revisions[0]?.reason).toBe('before_edit')
  })

  it('supports soft delete (trash), restore, and permanent delete', async () => {
    const { vault, vaultKey } = await createVault('StrongPass!1234', FAST_KDF)
    const doc = await encryptNote(vault.vault_id, vaultKey, 'note-del', {
      title: 'To Trash',
      content: 'Content'
    })
    await repo.saveNote(doc)

    // Soft delete (requires AAD-authenticated document with deleted_at set)
    const deletedAt = new Date().toISOString()
    const deletedDoc = await encryptNote(
      vault.vault_id,
      vaultKey,
      'note-del',
      { title: 'To Trash', content: 'Content' },
      { created_at: doc.created_at, updated_at: deletedAt, deleted_at: deletedAt }
    )
    const deleted = await repo.softDeleteNote('note-del', deletedDoc)
    expect(deleted?.deleted_at).toBe(deletedAt)
    expect(deleted?.document.deleted_at).toBe(deletedAt)
    expect(await repo.listNotes()).toHaveLength(0)
    expect(await repo.listNotes({ includeDeleted: true })).toHaveLength(1)

    // The text is still in the note, so the history needs no copy of it
    expect(await repo.listRevisions('note-del')).toHaveLength(0)

    // Restore from trash
    const restoredAt = new Date().toISOString()
    const restoredDoc = await encryptNote(
      vault.vault_id,
      vaultKey,
      'note-del',
      { title: 'To Trash', content: 'Content' },
      { created_at: doc.created_at, updated_at: restoredAt, deleted_at: null }
    )
    const restored = await repo.restoreNote('note-del', restoredDoc)
    expect(restored?.deleted_at).toBeNull()
    expect(restored?.document.deleted_at).toBeNull()
    expect(await repo.listNotes()).toHaveLength(1)

    // Permanent delete removes note and revisions
    await repo.permanentlyDeleteNote('note-del')
    expect(await repo.listNotes({ includeDeleted: true })).toHaveLength(0)
    expect(await repo.listRevisions('note-del')).toHaveLength(0)
  })

  it('P2-6: counts both dirty and conflict notes in countDirtyItems', async () => {
    const { vault, vaultKey } = await createVault('ConflictCount!12', FAST_KDF)
    await repo.saveVaultMeta(vault, { dirty: false })

    const dirtyDoc = await encryptNote(vault.vault_id, vaultKey, 'n-dirty', {
      title: 'Dirty',
      content: 'Body'
    })
    const conflictDoc = await encryptNote(vault.vault_id, vaultKey, 'n-conflict', {
      title: 'Conflict',
      content: 'Body'
    })
    const syncedDoc = await encryptNote(vault.vault_id, vaultKey, 'n-synced', {
      title: 'Synced',
      content: 'Body'
    })

    await repo.saveNote(dirtyDoc, { sync_status: 'dirty' })
    await repo.saveNote(conflictDoc, { sync_status: 'conflict' })
    await repo.saveNote(syncedDoc, { sync_status: 'synced' })

    expect(await repo.countDirtyItems()).toBe(2)
  })
})
