import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  type Argon2idParams,
  changeMasterPassword,
  checkVaultSeal,
  createVault,
  decryptNote,
  type EncryptedNoteDocument,
  encryptNote,
  rotateRecoveryKey,
  unlockVaultWithPassword,
  unlockVaultWithRecoveryKey,
  type VaultDocument
} from '@/lib/crypto'
import { applyPendingSoftDeletes, createNoteRepository, KageroNotesDB } from '@/lib/db'
import { purgeExpiredTrash } from '@/lib/trash'
import { runDeltaSync, wipeCloudAppDataForVault } from '../index'
import { InMemoryMockDrive } from './inMemoryDrive'

const FAST_KDF: Argon2idParams = {
  memoryKib: 1024,
  iterations: 1,
  parallelism: 1
}

describe('runDeltaSync (Google Drive appDataFolder)', () => {
  let dbA: KageroNotesDB
  let dbB: KageroNotesDB
  let repoA: ReturnType<typeof createNoteRepository>
  let repoB: ReturnType<typeof createNoteRepository>
  let drive: InMemoryMockDrive

  beforeEach(() => {
    dbA = new KageroNotesDB(`SyncDeviceA_${crypto.randomUUID()}`)
    dbB = new KageroNotesDB(`SyncDeviceB_${crypto.randomUUID()}`)
    repoA = createNoteRepository(dbA)
    repoB = createNoteRepository(dbB)
    drive = new InMemoryMockDrive()
  })

  afterEach(async () => {
    await dbA.delete()
    await dbB.delete()
  })

  it('pushes initial vault + notes and performs zero redundant downloads on subsequent sync', async () => {
    const { vault, vaultKey } = await createVault('SyncPass!12345', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })

    const n1 = await encryptNote(vault.vault_id, vaultKey, 'note-1', {
      title: 'SSH Config',
      content: 'Host prod'
    })
    await repoA.saveNote(n1)

    const res1 = await runDeltaSync({ drive, repo: repoA, vaultKey })
    expect(res1.status).toBe('ok')
    if (res1.status === 'ok') {
      expect(res1.vaultPushed).toBe(true)
      expect(res1.notesUploaded).toBe(1)
    }

    // Second sync with no changes -> 0 downloads and 0 uploads!
    drive.downloadCalls = 0
    drive.uploadCalls = 0
    const res2 = await runDeltaSync({ drive, repo: repoA, vaultKey })
    expect(res2.status).toBe('ok')
    expect(drive.downloadCalls).toBe(0)
    expect(drive.uploadCalls).toBe(0)
    expect(await repoA.countDirtyItems()).toBe(0)
  })

  it('pulls existing vault and notes cleanly onto a brand-new second device', async () => {
    const { vault, vaultKey } = await createVault('SyncPass!12345', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })
    const n1 = await encryptNote(vault.vault_id, vaultKey, 'note-1', {
      title: 'Shared Personal Note',
      content: 'Synced across Mac and iPhone'
    })
    await repoA.saveNote(n1)
    await runDeltaSync({ drive, repo: repoA, vaultKey })

    // Device B has empty IndexedDB -> syncs down vault + note
    const resB = await runDeltaSync({ drive, repo: repoB, vaultKey: null })
    expect(resB.status).toBe('ok')
    if (resB.status === 'ok') {
      expect(resB.vaultPulled).toBe(true)
      expect(resB.notesDownloaded).toBe(1)
    }

    const metaB = await repoB.getVaultMeta()
    expect(metaB?.vault.vault_id).toBe(vault.vault_id)
    const noteB = await repoB.getNote('note-1')
    expect(noteB).toBeDefined()
    const decrypted = await decryptNote(vaultKey, noteB!.document)
    expect(decrypted.title).toBe('Shared Personal Note')
  })

  it('aborts sync on vault_id mismatch without overwriting remote or local data', async () => {
    // Device A pushes Vault A to Drive
    const { vault: vaultA, vaultKey: keyA } = await createVault('PassA!123456', FAST_KDF)
    await repoA.saveVaultMeta(vaultA, { dirty: true })
    await runDeltaSync({ drive, repo: repoA, vaultKey: keyA })

    // Device B accidentally created a separate Vault B locally
    const { vault: vaultB, vaultKey: keyB } = await createVault('PassB!123456', FAST_KDF)
    await repoB.saveVaultMeta(vaultB, { dirty: true })

    const resB = await runDeltaSync({ drive, repo: repoB, vaultKey: keyB })
    expect(resB.status).toBe('vault_mismatch')
    if (resB.status === 'vault_mismatch') {
      expect(resB.localVaultId).toBe(vaultB.vault_id)
      expect(resB.remoteVaultId).toBe(vaultA.vault_id)
    }

    // Remote Drive still holds Vault A untouched
    const remoteFiles = await drive.listAppDataFiles()
    const vaultFile = remoteFiles.find((f) => f.name === 'vault.json')!
    const remoteRaw = await drive.downloadFile(vaultFile.id)
    expect(JSON.parse(remoteRaw).vault_id).toBe(vaultA.vault_id)
  })

  it('resolves true offline edit conflict by preserving remote AND creating a Conflict Copy', async () => {
    const { vault, vaultKey } = await createVault('ConflictPass!1', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })
    const initial = await encryptNote(vault.vault_id, vaultKey, 'note-shared', {
      title: 'API Keys',
      content: 'v1'
    })
    await repoA.saveNote(initial)
    await runDeltaSync({ drive, repo: repoA, vaultKey })

    // Device B pulls v1
    await runDeltaSync({ drive, repo: repoB, vaultKey })

    // Device A edits offline -> pushes v2-A to Drive
    const editA = await encryptNote(vault.vault_id, vaultKey, 'note-shared', {
      title: 'API Keys',
      content: 'v2 from Mac'
    })
    await repoA.saveNote(editA)
    await runDeltaSync({ drive, repo: repoA, vaultKey })

    // Device B ALSO edited offline from v1 -> v2-B, then syncs!
    const editB = await encryptNote(vault.vault_id, vaultKey, 'note-shared', {
      title: 'API Keys',
      content: 'v2 from iPhone'
    })
    await repoB.saveNote(editB)

    const resB = await runDeltaSync({ drive, repo: repoB, vaultKey })
    expect(resB.status).toBe('ok')
    if (resB.status === 'ok') {
      expect(resB.conflictCopiesCreated).toBe(1)
    }

    // Device B now has BOTH versions: original holds remote (Mac), Conflict Copy holds local (iPhone)
    const notesB = await repoB.listNotes()
    expect(notesB).toHaveLength(2)

    const decryptedB = await Promise.all(notesB.map((n) => decryptNote(vaultKey, n.document)))
    expect(decryptedB.some((p) => p.content === 'v2 from Mac')).toBe(true)
    const conflictNote = decryptedB.find((p) => p.title.startsWith('[競合 '))
    expect(conflictNote?.content).toBe('v2 from iPhone')

    // Device A syncs and receives the Conflict Copy too!
    await runDeltaSync({ drive, repo: repoA, vaultKey })
    expect(await repoA.listNotes()).toHaveLength(2)
  })

  it('takes an edit from another device without a conflict copy when the note was only moved here', async () => {
    const { vault, vaultKey } = await createVault('MoveSyncPass!1', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })
    const write = (content: string, order?: number) =>
      encryptNote(vault.vault_id, vaultKey, 'note-1', { title: '口座', content, order })
    await repoA.saveNote(await write('v1'))
    await runDeltaSync({ drive, repo: repoA, vaultKey })
    await runDeltaSync({ drive, repo: repoB, vaultKey })

    await repoA.saveNote(await write('v2'))
    await runDeltaSync({ drive, repo: repoA, vaultKey })
    const before = (await repoB.getNote('note-1'))!.document
    expect((await repoB.saveNotePosition(await write('v1', 5), before))?.sync_status).toBe('dirty')

    const res = await runDeltaSync({ drive, repo: repoB, vaultKey })
    expect(res.status === 'ok' && res.conflictCopiesCreated).toBe(0)
    const [only, ...rest] = await repoB.listNotes()
    expect(rest).toHaveLength(0)
    expect((await decryptNote(vaultKey, only!.document)).content).toBe('v2')

    // The replaced text went to the history. A move on the other device adds nothing to it
    expect(await repoB.listRevisions('note-1')).toHaveLength(1)
    const stored = (await repoA.getNote('note-1'))!.document
    await repoA.saveNotePosition(await write('v2', 9), stored)
    await runDeltaSync({ drive, repo: repoA, vaultKey })
    await runDeltaSync({ drive, repo: repoB, vaultKey })
    const moved = (await repoB.getNote('note-1'))!.document
    expect((await decryptNote(vaultKey, moved)).order).toBe(9)
    expect(await repoB.listRevisions('note-1')).toHaveLength(1)
  })

  it('still keeps both texts when a note was edited after it was moved', async () => {
    const { vault, vaultKey } = await createVault('MoveSyncPass!2', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })
    const write = (content: string, order?: number) =>
      encryptNote(vault.vault_id, vaultKey, 'note-1', { title: '口座', content, order })
    await repoA.saveNote(await write('v1'))
    await runDeltaSync({ drive, repo: repoA, vaultKey })
    await runDeltaSync({ drive, repo: repoB, vaultKey })

    await repoA.saveNote(await write('v2-A'))
    await runDeltaSync({ drive, repo: repoA, vaultKey })
    await repoB.saveNotePosition(await write('v1', 5), (await repoB.getNote('note-1'))!.document)
    await repoB.saveNote(await write('v2-B', 5))

    const res = await runDeltaSync({ drive, repo: repoB, vaultKey })
    expect(res.status === 'ok' && res.conflictCopiesCreated).toBe(1)

    // Editing first and moving afterwards is an edit too
    await repoB.saveNote(await write('v3-B', 5))
    await repoB.saveNotePosition(await write('v3-B', 6), (await repoB.getNote('note-1'))!.document)
    expect((await repoB.getNote('note-1'))?.moved_only).toBe(false)
  })

  it('refuses to move a note over text that was saved meanwhile', async () => {
    const { vault, vaultKey } = await createVault('MoveSyncPass!3', FAST_KDF)
    const write = (content: string, order?: number) =>
      encryptNote(vault.vault_id, vaultKey, 'note-1', { title: '口座', content, order })
    const old = await write('古い本文')
    await repoA.saveNote(old)
    await repoA.saveNote(await write('新しい本文'))

    expect(await repoA.saveNotePosition(await write('古い本文', 9), old)).toBeNull()
    const kept = (await repoA.getNote('note-1'))!.document
    expect((await decryptNote(vaultKey, kept)).content).toBe('新しい本文')
  })

  it('auto-purges soft-deleted notes older than 30 days from both Drive and local DB', async () => {
    const { vault, vaultKey } = await createVault('PurgePass!1234', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })

    const oldDeletedAt = new Date('2026-10-01T00:00:00.000Z').toISOString()
    const expiredNote = await encryptNote(
      vault.vault_id,
      vaultKey,
      'note-old-trash',
      { title: 'Old Trash', content: 'Delete me' },
      { created_at: oldDeletedAt, updated_at: oldDeletedAt, deleted_at: oldDeletedAt }
    )
    await repoA.saveNote(expiredNote)

    const res = await runDeltaSync({
      drive,
      repo: repoA,
      vaultKey,
      now: () => new Date('2026-12-03T00:00:00.000Z') // > 60 days later
    })

    expect(res.status).toBe('ok')
    if (res.status === 'ok') {
      expect(res.trashedPurged).toBe(1)
    }
    expect(await repoA.listNotes({ includeDeleted: true })).toHaveLength(0)
    const remainingFiles = await drive.listAppDataFiles()
    expect(remainingFiles.some((f) => f.name === 'note_note-old-trash.json')).toBe(false)
  })

  it('does not create duplicate note_revisions snapshots when marking pushed notes as synced', async () => {
    const { vault, vaultKey } = await createVault('NoDupRev!12345', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })

    // Initial save (0 revisions)
    const v1 = await encryptNote(vault.vault_id, vaultKey, 'note-rev-check', {
      title: 'Title v1',
      content: 'Body v1'
    })
    await repoA.saveNote(v1)
    await runDeltaSync({ drive, repo: repoA, vaultKey })
    expect(await repoA.listRevisions('note-rev-check')).toHaveLength(0)

    // Edit once (1 revision from before_edit), then sync -> must remain exactly 1 revision!
    const v2 = await encryptNote(vault.vault_id, vaultKey, 'note-rev-check', {
      title: 'Title v2',
      content: 'Body v2'
    })
    await repoA.saveNote(v2)
    await runDeltaSync({ drive, repo: repoA, vaultKey })
    expect(await repoA.listRevisions('note-rev-check')).toHaveLength(1)
  })

  it('flushes queued offline permanent deletes on next sync without resurrecting the note', async () => {
    const { vault, vaultKey } = await createVault('OfflinePurge!1', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })

    const note = await encryptNote(vault.vault_id, vaultKey, 'note-offline-del', {
      title: 'Delete Offline',
      content: 'Must stay deleted'
    })
    await repoA.saveNote(note)
    await runDeltaSync({ drive, repo: repoA, vaultKey })

    // Simulate offline permanent delete: queue remote delete and remove locally
    const stored = await repoA.getNote('note-offline-del')
    expect(stored?.drive_file_id).toBeTruthy()
    await repoA.queuePendingRemoteDelete('note-offline-del', stored!.drive_file_id)
    await repoA.permanentlyDeleteNote('note-offline-del')

    // Next sync must delete from Drive and NOT re-download it
    const res = await runDeltaSync({ drive, repo: repoA, vaultKey })
    expect(res.status).toBe('ok')
    if (res.status === 'ok') {
      expect(res.notesDownloaded).toBe(0)
      expect(res.trashedPurged).toBe(1)
    }

    expect(await repoA.listNotes({ includeDeleted: true })).toHaveLength(0)
    expect(await repoA.listPendingRemoteDeletes()).toHaveLength(0)
    const driveFiles = await drive.listAppDataFiles()
    expect(driveFiles.some((f) => f.name === 'note_note-offline-del.json')).toBe(false)
  })

  describe('expired trash, deleted on the device before any sync', () => {
    const LONG_AGO = '2026-10-01T00:00:00.000Z'
    const now = new Date('2026-12-03T00:00:00.000Z')
    const trashed = (vaultId: string, key: CryptoKey, id: string, deletedAt: string) =>
      encryptNote(
        vaultId,
        key,
        id,
        { title: id, content: 'x' },
        { created_at: LONG_AGO, updated_at: LONG_AGO, deleted_at: deletedAt }
      )

    it('needs no sync, and leaves notes that are still within 30 days', async () => {
      const { vault, vaultKey } = await createVault('TrashNoSync!12', FAST_KDF)
      await repoA.saveVaultMeta(vault, { dirty: true })
      await repoA.saveNote(await trashed(vault.vault_id, vaultKey, 'old', LONG_AGO))
      const recent = '2026-11-04T00:00:00.000Z' // 29 days
      await repoA.saveNote(await trashed(vault.vault_id, vaultKey, 'recent', recent))
      await repoA.saveNote(
        await encryptNote(vault.vault_id, vaultKey, 'kept', { title: 'kept', content: 'x' })
      )

      expect(await purgeExpiredTrash(vaultKey, { repo: repoA, now })).toBe(1)
      const left = await repoA.listNotes({ includeDeleted: true })
      expect(left.map((n) => n.id).sort()).toEqual(['kept', 'recent'])
      expect(await repoA.listPendingRemoteDeletes()).toHaveLength(0)
    })

    it('refuses a deletion date that is not the encrypted one, and a wrong key', async () => {
      const { vault, vaultKey } = await createVault('TrashForged!12', FAST_KDF)
      const other = await createVault('TrashOther!123', FAST_KDF)
      await repoA.saveVaultMeta(vault, { dirty: true })
      const doc = await encryptNote(vault.vault_id, vaultKey, 'n', { title: 'n', content: 'x' })
      await repoA.saveNote({ ...doc, deleted_at: LONG_AGO })
      expect(await purgeExpiredTrash(vaultKey, { repo: repoA, now })).toBe(0)
      await repoA.saveNote(await trashed(vault.vault_id, vaultKey, 'n', LONG_AGO))
      expect(await purgeExpiredTrash(other.vaultKey, { repo: repoA, now })).toBe(0)
    })

    it('deletes the copy on Drive at the next sync, if nobody touched it since', async () => {
      const { vault, vaultKey } = await createVault('TrashRemote!12', FAST_KDF)
      await repoA.saveVaultMeta(vault, { dirty: true })
      await repoA.saveNote(await trashed(vault.vault_id, vaultKey, 'old', LONG_AGO))
      await runDeltaSync({ drive, repo: repoA, vaultKey, now: () => new Date(LONG_AGO) })
      expect(await purgeExpiredTrash(vaultKey, { repo: repoA, now })).toBe(1)
      await runDeltaSync({ drive, repo: repoA, vaultKey, now: () => now })
      const names = (await drive.listAppDataFiles()).map((f) => f.name)
      expect(names).toEqual(['vault.json'])
      expect(await repoA.listPendingRemoteDeletes()).toHaveLength(0)
    })

    it('brings back a note that another device had restored in the meantime', async () => {
      const { vault, vaultKey } = await createVault('TrashRestore!1', FAST_KDF)
      await repoA.saveVaultMeta(vault, { dirty: true })
      await repoA.saveNote(await trashed(vault.vault_id, vaultKey, 'n', LONG_AGO))
      await runDeltaSync({ drive, repo: repoA, vaultKey, now: () => new Date(LONG_AGO) })

      const file = (await drive.listAppDataFiles()).find((f) => f.name === 'note_n.json')!
      const restored = await encryptNote(vault.vault_id, vaultKey, 'n', {
        title: 'restored elsewhere',
        content: 'x'
      })
      await drive.updateFile(file.id, JSON.stringify(restored))

      expect(await purgeExpiredTrash(vaultKey, { repo: repoA, now })).toBe(1)
      await runDeltaSync({ drive, repo: repoA, vaultKey, now: () => now })
      const [note] = await repoA.listNotes()
      expect(note?.id).toBe('n')
      expect((await decryptNote(vaultKey, note!.document)).title).toBe('restored elsewhere')
      expect((await drive.listAppDataFiles()).some((f) => f.name === 'note_n.json')).toBe(true)
      expect(await repoA.listPendingRemoteDeletes()).toHaveLength(0)
    })
  })

  it('P0-1: preserves newer local edits saved while sync upload is in flight', async () => {
    const { vault, vaultKey } = await createVault('ConcurrentEdit!1', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })

    const v1 = await encryptNote(vault.vault_id, vaultKey, 'note-concurrent', {
      title: 'Note',
      content: 'v1 initial'
    })
    await repoA.saveNote(v1)
    await runDeltaSync({ drive, repo: repoA, vaultKey })

    // User saves v2 locally
    const v2 = await encryptNote(vault.vault_id, vaultKey, 'note-concurrent', {
      title: 'Note',
      content: 'v2 being uploaded'
    })
    await repoA.saveNote(v2)

    // Intercept drive.updateFile to simulate user saving v3 while v2 upload is in flight
    const originalUpdate = drive.updateFile.bind(drive)
    drive.updateFile = async (fileId: string, content: string) => {
      const res = await originalUpdate(fileId, content)
      const v3 = await encryptNote(vault.vault_id, vaultKey, 'note-concurrent', {
        title: 'Note',
        content: 'v3 edited during sync'
      })
      await repoA.saveNote(v3)
      return res
    }

    await runDeltaSync({ drive, repo: repoA, vaultKey })

    const storedAfter = await repoA.getNote('note-concurrent')
    expect(storedAfter).toBeDefined()
    expect(storedAfter?.sync_status).toBe('dirty')
    const decrypted = await decryptNote(vaultKey, storedAfter!.document)
    expect(decrypted.content).toBe('v3 edited during sync')
  })

  it('P0-2: re-uploads all local synced notes instead of deleting them when remote Drive has no vault', async () => {
    const { vault, vaultKey } = await createVault('EmptyDriveSurvive!1', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })

    const n1 = await encryptNote(vault.vault_id, vaultKey, 'note-survive', {
      title: 'Must Survive',
      content: 'Important credential'
    })
    await repoA.saveNote(n1)
    await runDeltaSync({ drive, repo: repoA, vaultKey })

    // Simulate user clearing Drive hidden app data or connecting a fresh Google account
    const emptyDrive = new InMemoryMockDrive()
    const res = await runDeltaSync({ drive: emptyDrive, repo: repoA, vaultKey })

    expect(res.status).toBe('ok')
    if (res.status === 'ok') {
      expect(res.vaultPushed).toBe(true)
      expect(res.notesUploaded).toBe(1)
      expect(res.notesDeletedLocally).toBe(0)
    }

    const localAfter = await repoA.getNote('note-survive')
    expect(localAfter).toBeDefined()
    expect(localAfter?.deleted_at).toBeNull()

    const remoteFiles = await emptyDrive.listAppDataFiles()
    expect(remoteFiles.some((f) => f.name === 'vault.json')).toBe(true)
    expect(remoteFiles.some((f) => f.name === 'note_note-survive.json')).toBe(true)
  })

  it('resumes an interrupted first upload instead of moving the notes not yet sent to the trash', async () => {
    const { vault, vaultKey } = await createVault('ResumePass!12', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })
    // Notes already synced to another Google account (or to cloud data that was just overwritten)
    for (const id of ['n1', 'n2', 'n3']) {
      const doc = await encryptNote(vault.vault_id, vaultKey, id, { title: id, content: id })
      await repoA.saveNote(doc, {
        sync_status: 'synced',
        drive_file_id: `elsewhere-${id}`,
        base_md5: 'old-md5'
      })
    }

    const createFile = drive.createFile.bind(drive)
    drive.createFile = async (name, content) => {
      if (name === 'note_n2.json') throw new Error('network down')
      return await createFile(name, content)
    }
    await expect(runDeltaSync({ drive, repo: repoA, vaultKey })).rejects.toThrow('network down')

    drive.createFile = createFile
    const res = await runDeltaSync({ drive, repo: repoA, vaultKey })
    expect(res).toMatchObject({ status: 'ok', notesDeletedLocally: 0, conflictCopiesCreated: 0 })
    for (const id of ['n1', 'n2', 'n3']) {
      expect(await repoA.getNote(id)).toMatchObject({ deleted_at: null, sync_status: 'synced' })
    }
    const names = (await drive.listAppDataFiles()).map((f) => f.name).sort()
    expect(names).toEqual(['note_n1.json', 'note_n2.json', 'note_n3.json', 'vault.json'])
  })

  it('reports a failed transfer only after the others have stopped, so syncs never overlap', async () => {
    const { vault, vaultKey } = await createVault('NoOverlap!1234', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })
    for (let i = 0; i < 12; i++) {
      const id = `m${String(i).padStart(2, '0')}`
      await repoA.saveNote(
        await encryptNote(vault.vault_id, vaultKey, id, { title: id, content: id })
      )
    }
    let running = 0
    let started = 0
    const createFile = drive.createFile.bind(drive)
    drive.createFile = async (name, content) => {
      if (name === 'vault.json') return await createFile(name, content)
      started++
      if (name === 'note_m00.json') throw new Error('network down')
      running++
      await new Promise((r) => setTimeout(r, 20))
      const meta = await createFile(name, content)
      running--
      return meta
    }

    await expect(runDeltaSync({ drive, repo: repoA, vaultKey })).rejects.toThrow('network down')
    expect(running).toBe(0)
    expect(started).toBe(6)
  })

  it('P0-2: soft-deletes (moves to trash) and preserves revisions when a single synced note is missing on existing remote vault', async () => {
    const { vault, vaultKey } = await createVault('SoftDeleteFallback!1', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })

    const v1 = await encryptNote(vault.vault_id, vaultKey, 'note-missing', {
      title: 'Note v1',
      content: 'Body v1'
    })
    await repoA.saveNote(v1)
    const v2 = await encryptNote(vault.vault_id, vaultKey, 'note-missing', {
      title: 'Note v2',
      content: 'Body v2'
    })
    await repoA.saveNote(v2)
    await runDeltaSync({ drive, repo: repoA, vaultKey })

    // Remove only the note file from Drive (vault.json remains)
    const files = await drive.listAppDataFiles()
    const noteFile = files.find((f) => f.name === 'note_note-missing.json')!
    await drive.deleteFile(noteFile.id)

    const res = await runDeltaSync({ drive, repo: repoA, vaultKey })
    expect(res.status).toBe('ok')
    if (res.status === 'ok') {
      expect(res.notesDeletedLocally).toBe(1)
    }

    // Note is in trash (not permanently erased) and revisions are preserved
    const stored = await repoA.getNote('note-missing')
    expect(stored).toBeDefined()
    expect(stored?.deleted_at).not.toBeNull()
    const revisions = await repoA.listRevisions('note-missing')
    expect(revisions).toHaveLength(1)
  })

  it('P0-3: refuses to auto-purge a note whose deleted_at on Drive was tampered to >30 days ago', async () => {
    const { vault, vaultKey } = await createVault('TamperDeleteAt!1', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })

    const note = await encryptNote(vault.vault_id, vaultKey, 'note-tamper-del', {
      title: 'Keep Me',
      content: 'Do not purge me'
    })
    await repoA.saveNote(note)
    await runDeltaSync({ drive, repo: repoA, vaultKey })

    // Attacker tampers with deleted_at on Drive to 60 days ago
    const files = await drive.listAppDataFiles()
    const noteFile = files.find((f) => f.name === 'note_note-tamper-del.json')!
    const raw = await drive.downloadFile(noteFile.id)
    const tampered = {
      ...JSON.parse(raw),
      deleted_at: new Date('2026-09-01T00:00:00.000Z').toISOString()
    }
    await drive.updateFile(noteFile.id, JSON.stringify(tampered))

    const res = await runDeltaSync({
      drive,
      repo: repoA,
      vaultKey,
      now: () => new Date('2026-12-03T00:00:00.000Z')
    })

    expect(res.status).toBe('ok')
    if (res.status === 'ok') {
      expect(res.trashedPurged).toBe(0)
    }
    expect(await repoA.getNote('note-tamper-del')).toBeDefined()
  })

  it('R-3: creates a conflict copy instead of overwriting remote when local edits happen during downloadFile', async () => {
    const { vault, vaultKey } = await createVault('DownloadRace!123', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })

    const v1 = await encryptNote(vault.vault_id, vaultKey, 'note-dl-race', {
      title: 'Base',
      content: 'Base body'
    })
    await repoA.saveNote(v1)
    await runDeltaSync({ drive, repo: repoA, vaultKey })

    // Device B pulls and updates the note on Drive
    await runDeltaSync({ drive, repo: repoB, vaultKey })
    const remoteUpdate = await encryptNote(vault.vault_id, vaultKey, 'note-dl-race', {
      title: 'Remote Device B',
      content: 'Remote content that must not be overwritten'
    })
    await repoB.saveNote(remoteUpdate)
    await runDeltaSync({ drive, repo: repoB, vaultKey })

    // On Device A, intercept downloadFile to simulate user saving a local edit while download is in flight
    let intercepted = false
    const originalDownload = drive.downloadFile.bind(drive)
    drive.downloadFile = async (fileId: string) => {
      const result = await originalDownload(fileId)
      if (!intercepted) {
        intercepted = true
        const localEdit = await encryptNote(vault.vault_id, vaultKey, 'note-dl-race', {
          title: 'Local Device A',
          content: 'Local concurrent edit during download'
        })
        await repoA.saveNote(localEdit)
      }
      return result
    }

    // Sync 1: download in flight while local edit is saved
    await runDeltaSync({ drive, repo: repoA, vaultKey })

    // Sync 2: must detect true conflict, preserve remote, and create a Conflict Copy
    const res2 = await runDeltaSync({ drive, repo: repoA, vaultKey })
    expect(res2.status).toBe('ok')
    if (res2.status === 'ok') {
      expect(res2.conflictCopiesCreated).toBe(1)
    }

    const allNotesA = await repoA.listNotes()
    expect(allNotesA).toHaveLength(2)
    const decryptedTitles = await Promise.all(
      allNotesA.map(async (r) => (await decryptNote(vaultKey, r.document)).title)
    )
    expect(decryptedTitles).toContain('Remote Device B')
    expect(decryptedTitles.some((t) => t.includes('Local Device A'))).toBe(true)
  })

  it('R-4: never diverges record.deleted_at from document.deleted_at when soft-delete triggers while locked', async () => {
    const { vault, vaultKey } = await createVault('LockedSoftDel!12', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })

    const note = await encryptNote(vault.vault_id, vaultKey, 'note-locked-del', {
      title: 'Locked Target',
      content: 'Deleted on Drive while locked'
    })
    await repoA.saveNote(note)
    await runDeltaSync({ drive, repo: repoA, vaultKey })

    // Remove note from Drive while vault is still intact
    const files = await drive.listAppDataFiles()
    const noteFile = files.find((f) => f.name === 'note_note-locked-del.json')!
    await drive.deleteFile(noteFile.id)

    // Sync while LOCKED (vaultKey: null)
    const res = await runDeltaSync({ drive, repo: repoA, vaultKey: null })
    expect(res.status).toBe('ok')

    const storedWhileLocked = await repoA.getNote('note-locked-del')
    expect(storedWhileLocked).toBeDefined()
    // Record deleted_at and document deleted_at MUST NEVER diverge!
    expect(storedWhileLocked?.deleted_at).toBe(storedWhileLocked?.document.deleted_at)
    expect(storedWhileLocked?.document.deleted_at).toBeNull()
    expect(storedWhileLocked?.pending_soft_delete).toBe(true)

    // On unlock, applyPendingSoftDeletes re-encrypts with AAD-authenticated deleted_at
    const applied = await applyPendingSoftDeletes(vaultKey, repoA)
    expect(applied).toBe(1)

    const storedAfterUnlock = await repoA.getNote('note-locked-del')
    expect(storedAfterUnlock?.pending_soft_delete).toBe(false)
    expect(storedAfterUnlock?.deleted_at).not.toBeNull()
    expect(storedAfterUnlock?.deleted_at).toBe(storedAfterUnlock?.document.deleted_at)
    const decrypted = await decryptNote(vaultKey, storedAfterUnlock!.document)
    expect(decrypted.title).toBe('Locked Target')
  })

  it('R-8: aborts Case B soft-delete and keeps note dirty if user edits it while sync is in flight', async () => {
    const { vault, vaultKey } = await createVault('SoftDelRace!1234', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })

    const note = await encryptNote(vault.vault_id, vaultKey, 'note-r8', {
      title: 'Original',
      content: 'Initial body'
    })
    await repoA.saveNote(note)
    await runDeltaSync({ drive, repo: repoA, vaultKey })

    // Delete note on Drive (so Case B sees local synced & !remote)
    const files = await drive.listAppDataFiles()
    const noteFile = files.find((f) => f.name === 'note_note-r8.json')!
    await drive.deleteFile(noteFile.id)

    // Simulate user editing the note right after sync lists local notes (before Case B soft-delete writes)
    let injected = false
    const origSoftDelete = repoA.softDeleteNote
    const racedRepo: typeof repoA = {
      ...repoA,
      softDeleteNote: async (noteId, updatedDocument, options) => {
        if (!injected && noteId === 'note-r8') {
          injected = true
          const concurrentEdit = await encryptNote(vault.vault_id, vaultKey, 'note-r8', {
            title: 'User Concurrent Edit',
            content: 'Must not be overwritten by soft-delete'
          })
          await repoA.saveNote(concurrentEdit)
        }
        return origSoftDelete(noteId, updatedDocument, options)
      }
    }

    await runDeltaSync({ drive, repo: racedRepo, vaultKey })

    const stored = await repoA.getNote('note-r8')
    expect(stored).toBeDefined()
    expect(stored?.deleted_at).toBeNull()
    expect(stored?.sync_status).toBe('dirty')
    expect((await decryptNote(vaultKey, stored!.document)).title).toBe('User Concurrent Edit')
  })

  it('P1-2: merges concurrent vault.json password change and recovery key rotation at slot level', async () => {
    const { vault, vaultKey } = await createVault('InitialPass!1234', FAST_KDF, {
      extractable: true
    })
    await repoA.saveVaultMeta(vault, { dirty: true })
    await runDeltaSync({ drive, repo: repoA, vaultKey })

    // Device B pulls initial vault (v1)
    await runDeltaSync({ drive, repo: repoB, vaultKey })

    // Wait 5ms so slot timestamps advance cleanly
    await new Promise((r) => setTimeout(r, 5))

    // Device A changes master password offline (local v2, dirty)
    const vaultA = (await repoA.getVaultMeta())!.vault
    const updatedByA = await changeMasterPassword(vaultA, vaultKey, 'NewPassFromA!123', FAST_KDF)
    await repoA.saveVaultMeta(updatedByA, { dirty: true })

    await new Promise((r) => setTimeout(r, 5))

    // Device B rotates recovery key TWICE (so remote version 3 > local version 2) and syncs to Drive
    const vaultB = (await repoB.getVaultMeta())!.vault
    const rot1 = await rotateRecoveryKey(vaultB, vaultKey)
    const rot2 = await rotateRecoveryKey(rot1.vault, vaultKey)
    await repoB.saveVaultMeta(rot2.vault, { dirty: true })
    await runDeltaSync({ drive, repo: repoB, vaultKey })

    // Now Device A syncs: must NOT discard A's password change even though remote version (3) > local version (2)
    const resA = await runDeltaSync({ drive, repo: repoA, vaultKey })
    expect(resA.status).toBe('ok')

    const mergedVault = (await repoA.getVaultMeta())!.vault
    expect(mergedVault.version).toBe(4) // max(2, 3) + 1

    // Both Device A's new password AND Device B's latest recovery key must unlock the merged vault!
    await expect(unlockVaultWithPassword(mergedVault, 'NewPassFromA!123')).resolves.toBeDefined()
    await expect(unlockVaultWithRecoveryKey(mergedVault, rot2.recoveryKey)).resolves.toBeDefined()
  })

  describe('a key file on Drive that nobody with the key wrote', () => {
    const setUp = async () => {
      const { vault, vaultKey, recoveryKey } = await createVault('GenuinePass!12', FAST_KDF, {
        extractable: true
      })
      await repoA.saveVaultMeta(vault, { dirty: true })
      await runDeltaSync({ drive, repo: repoA, vaultKey })
      const file = (await drive.listAppDataFiles()).find((f) => f.name === 'vault.json')!
      const put = (v: unknown) => drive.updateFile(file.id, JSON.stringify(v))
      const onDrive = async () => JSON.parse(await drive.downloadFile(file.id))
      return { vault, vaultKey, recoveryKey, put, onDrive }
    }
    const broken = (vault: VaultDocument): VaultDocument => {
      const wrapped_key = btoa('x'.repeat(48))
      return {
        ...vault,
        version: 99,
        slots: {
          password: {
            ...vault.slots.password,
            wrapped_key,
            updated_at: '2030-01-01T00:00:00.000Z'
          },
          recovery: { ...vault.slots.recovery, wrapped_key, updated_at: '2030-01-01T00:00:00.000Z' }
        }
      }
    }

    it('cannot shut the owner out, with a wrong seal or with none, and is repaired', async () => {
      const { vault, vaultKey, recoveryKey, put, onDrive } = await setUp()
      const { seal: _, ...unsealed } = broken(vault)
      for (const forged of [broken(vault), unsealed]) {
        for (const dirty of [false, true]) {
          await put(forged)
          await repoA.saveVaultMeta(vault, { dirty })
          const res = await runDeltaSync({ drive, repo: repoA, vaultKey })
          expect(res.status === 'ok' && res.vaultRepaired).toBe(true)
          const kept = (await repoA.getVaultMeta())!.vault
          await expect(unlockVaultWithPassword(kept, 'GenuinePass!12')).resolves.toBeDefined()
          await expect(unlockVaultWithRecoveryKey(kept, recoveryKey)).resolves.toBeDefined()
          expect(await onDrive()).toEqual(vault)
        }
      }
    })

    it('cannot bring an old password back by raising its version', async () => {
      const { vault, vaultKey, put } = await setUp()
      const changed = await changeMasterPassword(vault, vaultKey, 'ChangedPass!12', FAST_KDF)
      await repoA.saveVaultMeta(changed, { dirty: true })
      await runDeltaSync({ drive, repo: repoA, vaultKey })

      await put({ ...vault, version: 50, updated_at: '2030-01-01T00:00:00.000Z' })
      await runDeltaSync({ drive, repo: repoA, vaultKey })
      // Put back as it was, seal and all, it is only older
      await put(vault)
      await runDeltaSync({ drive, repo: repoA, vaultKey })

      const kept = (await repoA.getVaultMeta())!.vault
      await expect(unlockVaultWithPassword(kept, 'ChangedPass!12')).resolves.toBeDefined()
      await expect(unlockVaultWithPassword(kept, 'GenuinePass!12')).rejects.toThrow()
    })

    it('is left alone while locked, and when this device has no good one either', async () => {
      const { vault, vaultKey, put, onDrive } = await setUp()
      await put(broken(vault))
      const locked = await runDeltaSync({ drive, repo: repoA, vaultKey: null })
      expect(locked.status === 'ok' && locked.vaultRepaired).toBe(false)
      expect((await repoA.getVaultMeta())!.vault).toEqual(vault)

      const doubtful = { ...vault, version: 5 }
      await repoA.saveVaultMeta(doubtful, { dirty: false })
      const res = await runDeltaSync({ drive, repo: repoA, vaultKey })
      expect(res.status === 'ok' && res.vaultSuspect).toBe(true)
      expect((await repoA.getVaultMeta())!.vault).toEqual(doubtful)
      expect(await onDrive()).toEqual(broken(vault))
    })

    it('seals what it merges, so that the other device takes it in', async () => {
      const { vault, vaultKey } = await setUp()
      await runDeltaSync({ drive, repo: repoB, vaultKey })
      await new Promise((r) => setTimeout(r, 5))
      const byA = await changeMasterPassword(vault, vaultKey, 'FromDeviceA!12', FAST_KDF)
      const byB = await rotateRecoveryKey(vault, vaultKey)
      await repoA.saveVaultMeta(byA, { dirty: true })
      await repoB.saveVaultMeta(byB.vault, { dirty: true })
      await runDeltaSync({ drive, repo: repoA, vaultKey })
      await runDeltaSync({ drive, repo: repoB, vaultKey })
      await runDeltaSync({ drive, repo: repoA, vaultKey })
      const merged = (await repoA.getVaultMeta())!.vault
      expect(await checkVaultSeal(merged, vaultKey)).toBe('valid')
      expect(merged).toEqual((await repoB.getVaultMeta())!.vault)
      await expect(unlockVaultWithPassword(merged, 'FromDeviceA!12')).resolves.toBeDefined()
      await expect(unlockVaultWithRecoveryKey(merged, byB.recoveryKey)).resolves.toBeDefined()
    })
  })

  it('P1-5: rejects remote note whose filename ID mismatches document.id and reports remoteInvalid', async () => {
    const { vault, vaultKey } = await createVault('IdMismatch!12345', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })

    const victimNote = await encryptNote(vault.vault_id, vaultKey, 'note-B', {
      title: 'Original Note B',
      content: 'Must not be overwritten by note_A.json'
    })
    await repoA.saveNote(victimNote)
    await runDeltaSync({ drive, repo: repoA, vaultKey })

    // Attacker places a file named note_note-A.json whose document.id is 'note-B'
    const spoofedDoc = await encryptNote(vault.vault_id, vaultKey, 'note-B', {
      title: 'Spoofed Overwrite',
      content: 'From wrong filename'
    })
    await drive.createFile('note_note-A.json', JSON.stringify(spoofedDoc))

    // Also place a malformed JSON file
    await drive.createFile('note_note-corrupt.json', '{not-valid-json')

    const res = await runDeltaSync({ drive, repo: repoA, vaultKey })
    expect(res.status).toBe('ok')
    if (res.status === 'ok') {
      expect(res.remoteInvalid).toContain('note-A')
      expect(res.remoteInvalid).toContain('note-corrupt')
    }

    // Original note-B must remain untouched!
    const storedB = await repoA.getNote('note-B')
    expect((await decryptNote(vaultKey, storedB!.document)).title).toBe('Original Note B')
  })

  it('R-9: overwrites corrupt/ID-mismatched remote file in Case C with verified local note', async () => {
    const { vault, vaultKey } = await createVault('InvalidRemoteR9!1', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })

    const initial = await encryptNote(vault.vault_id, vaultKey, 'note-r9', {
      title: 'Initial R9',
      content: 'Base'
    })
    await repoA.saveNote(initial)
    await runDeltaSync({ drive, repo: repoA, vaultKey })

    // Local edits the note (becomes dirty)
    const localEdit = await encryptNote(vault.vault_id, vaultKey, 'note-r9', {
      title: 'Recovered Local R9',
      content: 'Must upload over corrupt remote'
    })
    await repoA.saveNote(localEdit)

    // Remote file becomes corrupt JSON (or ID-mismatched)
    const files = await drive.listAppDataFiles()
    const noteFile = files.find((f) => f.name === 'note_note-r9.json')!
    await drive.updateFile(noteFile.id, '{corrupt-remote-json')

    const res1 = await runDeltaSync({ drive, repo: repoA, vaultKey })
    expect(res1.status).toBe('ok')
    if (res1.status === 'ok') {
      expect(res1.remoteInvalid).toContain('note-r9')
      expect(res1.notesUploaded).toBe(1)
    }

    const stored = await repoA.getNote('note-r9')
    expect(stored?.sync_status).toBe('synced')

    const remoteRaw = await drive.downloadFile(noteFile.id)
    const remoteDoc = JSON.parse(remoteRaw) as EncryptedNoteDocument
    expect(remoteDoc.id).toBe('note-r9')
    expect((await decryptNote(vaultKey, remoteDoc)).title).toBe('Recovered Local R9')
  })

  it('never puts a damaged or forged note over the good one, and repairs Drive', async () => {
    const { vault, vaultKey } = await createVault('ForgedNote!123', FAST_KDF)
    await repoA.saveVaultMeta(vault, { dirty: true })
    const good = await encryptNote(vault.vault_id, vaultKey, 'n', { title: 'good', content: 'x' })
    await repoA.saveNote(good)
    await runDeltaSync({ drive, repo: repoA, vaultKey })
    const file = (await drive.listAppDataFiles()).find((f) => f.name === 'note_n.json')!
    const forged = { ...good, payload: { ...good.payload, ciphertext: btoa('forged-ciphertext') } }
    await drive.updateFile(file.id, JSON.stringify(forged))

    // Locked, it cannot tell, and leaves both as they are
    await runDeltaSync({ drive, repo: repoA, vaultKey: null })
    expect((await repoA.getNote('n'))?.document).toEqual(good)

    const res = await runDeltaSync({ drive, repo: repoA, vaultKey })
    expect(res.status === 'ok' && res.remoteInvalid).toEqual(['n'])
    expect((await repoA.getNote('n'))?.document).toEqual(good)
    expect(JSON.parse(await drive.downloadFile(file.id))).toEqual(good)
  })

  it('wipeCloudAppDataForVault deletes note_*.json before vault.json and leaves non-Kagero files untouched', async () => {
    const drive = new InMemoryMockDrive()
    const deletedOrder: string[] = []
    const origDelete = drive.deleteFile.bind(drive)
    drive.deleteFile = async (fileId: string) => {
      const files = await drive.listAppDataFiles()
      const meta = files.find((f) => f.id === fileId)
      if (meta) deletedOrder.push(meta.name)
      await origDelete(fileId)
    }

    const { vault: remoteVault, vaultKey: remoteKey } = await createVault('RemotePass!12', FAST_KDF)
    const remoteNote = await encryptNote(remoteVault.vault_id, remoteKey, 'old-note', {
      title: 'Old',
      content: 'Remote'
    })
    await drive.createFile('vault.json', JSON.stringify(remoteVault))
    await drive.createFile('note_old-note.json', JSON.stringify(remoteNote))
    await drive.createFile('unrelated-file.txt', 'keep me')

    const result = await wipeCloudAppDataForVault(drive, remoteVault.vault_id)
    expect(result).toEqual({ deletedNotes: 1, deletedVaultFiles: 1 })
    expect(deletedOrder).toEqual(['note_old-note.json', 'vault.json'])

    const remaining = await drive.listAppDataFiles()
    expect(remaining.map((f) => f.name)).toEqual(['unrelated-file.txt'])
  })

  it('wipeCloudAppDataForVault refuses to delete any file when remote vault_id does not match', async () => {
    const drive = new InMemoryMockDrive()
    const { vault: remoteVault, vaultKey: remoteKey } = await createVault('RemotePass!12', FAST_KDF)
    const remoteNote = await encryptNote(remoteVault.vault_id, remoteKey, 'old-note', {
      title: 'Old',
      content: 'Remote'
    })
    await drive.createFile('vault.json', JSON.stringify(remoteVault))
    await drive.createFile('note_old-note.json', JSON.stringify(remoteNote))

    await expect(wipeCloudAppDataForVault(drive, 'different-vault-id')).rejects.toThrow(
      /データが変わったため/
    )

    const remaining = await drive.listAppDataFiles()
    expect(remaining.map((f) => f.name).sort()).toEqual(['note_old-note.json', 'vault.json'])
  })
})
