import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  type Argon2idParams,
  createVault,
  decryptNote,
  encryptNote,
  utf8ToBytes
} from '@/lib/crypto'
import { createNoteRepository, KageroNotesDB } from '@/lib/db'
import {
  buildPlaintextMarkdownZip,
  buildZipArchive,
  crc32,
  createEncryptedBackup,
  dryRunVerifyBackup,
  mergeBackupIntoVault,
  parseAndVerifyBackupArchive,
  restoreBackupReplace
} from '../index'

const FAST_KDF: Argon2idParams = {
  memoryKib: 1024,
  iterations: 1,
  parallelism: 1
}

describe('encrypted backup (.kagero.json)', () => {
  let testDb: KageroNotesDB
  let repo: ReturnType<typeof createNoteRepository>

  beforeEach(() => {
    testDb = new KageroNotesDB(`KageroBackupTest_${crypto.randomUUID()}`)
    repo = createNoteRepository(testDb)
  })

  afterEach(async () => {
    await testDb.delete()
  })

  it('creates, verifies integrity, and dry-run decrypts with password or recovery key', async () => {
    const pw = 'BackupMasterPass!1234'
    const { vault, vaultKey, recoveryKey } = await createVault(pw, FAST_KDF)
    const note1 = await encryptNote(vault.vault_id, vaultKey, 'n-1', {
      title: 'Note One',
      content: 'Secret body 1'
    })
    const note2 = await encryptNote(vault.vault_id, vaultKey, 'n-2', {
      title: '日本語ノート',
      content: '秘密のメモ 🔐'
    })

    const archive = await createEncryptedBackup(vault, [note1, note2])
    const serialized = JSON.stringify(archive)
    const parsed = await parseAndVerifyBackupArchive(serialized)

    expect(parsed.notes).toHaveLength(2)

    // Dry-run with password
    const pwCheck = await dryRunVerifyBackup(parsed, { type: 'password', value: pw })
    expect(pwCheck.ok).toBe(true)
    expect(pwCheck.decryptedCount).toBe(2)
    expect(pwCheck.failedNoteIds).toHaveLength(0)

    // Dry-run with recovery key
    const rkCheck = await dryRunVerifyBackup(parsed, { type: 'recovery', value: recoveryKey })
    expect(rkCheck.ok).toBe(true)
    expect(rkCheck.decryptedCount).toBe(2)

    // Dry-run with wrong password
    const badCheck = await dryRunVerifyBackup(parsed, { type: 'password', value: 'WrongPass!' })
    expect(badCheck.ok).toBe(false)
    expect(badCheck.decryptedCount).toBe(0)
  })

  it('rejects tampered backup files via SHA-256 integrity check', async () => {
    const { vault, vaultKey } = await createVault('TamperBackup!123', FAST_KDF)
    const note = await encryptNote(vault.vault_id, vaultKey, 'n-1', {
      title: 'Original',
      content: 'Body'
    })

    const archive = await createEncryptedBackup(vault, [note])
    const tampered = {
      ...archive,
      exported_at: '2099-01-01T00:00:00.000Z'
    }

    await expect(parseAndVerifyBackupArchive(JSON.stringify(tampered))).rejects.toThrow(
      /壊れているか、中身が書き換えられています/
    )
    await expect(parseAndVerifyBackupArchive(JSON.stringify(tampered))).rejects.not.toThrow(
      /改ざん/
    )
  })

  it('restores a full backup into an empty repository (replace mode)', async () => {
    const { vault, vaultKey } = await createVault('ReplacePass!1234', FAST_KDF)
    const note = await encryptNote(vault.vault_id, vaultKey, 'n-restore', {
      title: 'Restored Note',
      content: 'Restored Body'
    })
    const archive = await createEncryptedBackup(vault, [note])

    await restoreBackupReplace(archive, repo)

    const storedVault = await repo.getVaultMeta()
    expect(storedVault?.vault.vault_id).toBe(vault.vault_id)
    const storedNotes = await repo.listNotes({ includeDeleted: true })
    expect(storedNotes).toHaveLength(1)
    const decrypted = await decryptNote(vaultKey, storedNotes[0]!.document)
    expect(decrypted.title).toBe('Restored Note')
  })

  it('merges backup without silently overwriting: adds new, skips identical, creates conflict copy on diff', async () => {
    const { vault, vaultKey } = await createVault('MergePass!1234', FAST_KDF)
    await repo.saveVaultMeta(vault)

    // Local has note-same (identical) and note-diff (locally edited)
    const localSame = await encryptNote(vault.vault_id, vaultKey, 'note-same', {
      title: 'Unchanged',
      content: 'Same body'
    })
    const localDiff = await encryptNote(vault.vault_id, vaultKey, 'note-diff', {
      title: 'Shared ID',
      content: 'Local newer edit'
    })
    await repo.saveNote(localSame)
    await repo.saveNote(localDiff)

    // Incoming backup has note-same (identical), note-diff (older/different body), and note-new
    const backupSame = await encryptNote(vault.vault_id, vaultKey, 'note-same', {
      title: 'Unchanged',
      content: 'Same body'
    })
    const backupDiff = await encryptNote(vault.vault_id, vaultKey, 'note-diff', {
      title: 'Shared ID',
      content: 'Backup older content'
    })
    const backupNew = await encryptNote(vault.vault_id, vaultKey, 'note-new', {
      title: 'Recovered Note',
      content: 'Brand new from backup'
    })

    const archive = await createEncryptedBackup(vault, [backupSame, backupDiff, backupNew])

    const summary = await mergeBackupIntoVault(archive, {
      currentVaultId: vault.vault_id,
      currentVaultKey: vaultKey,
      repo
    })

    expect(summary).toEqual({
      added: 1,
      restored: 0,
      skipped: 1,
      conflictCopies: 1,
      failed: 0
    })

    const allNotes = await repo.listNotes({ includeDeleted: true })
    expect(allNotes).toHaveLength(4) // localSame + localDiff + backupNew + conflictCopy

    // Original localDiff must remain untouched!
    const preserved = await repo.getNote('note-diff')
    const preservedPayload = await decryptNote(vaultKey, preserved!.document)
    expect(preservedPayload.content).toBe('Local newer edit')

    // Conflict copy must contain backup content
    const decryptedAll = await Promise.all(allNotes.map((n) => decryptNote(vaultKey, n.document)))
    const conflictCopy = decryptedAll.find((p) => p.title.startsWith('[復元競合 '))
    expect(conflictCopy).toBeDefined()
    expect(conflictCopy?.content).toBe('Backup older content')
  })

  it('restores a locally trashed note when merging an active copy from backup', async () => {
    const { vault, vaultKey } = await createVault('TrashRestore!12', FAST_KDF)
    await repo.saveVaultMeta(vault)

    const activeDoc = await encryptNote(vault.vault_id, vaultKey, 'note-trashed', {
      title: 'Accidental Delete',
      content: 'Important credentials'
    })
    await repo.saveNote(activeDoc)
    const deletedAt = new Date().toISOString()
    const trashedDoc = await encryptNote(
      vault.vault_id,
      vaultKey,
      'note-trashed',
      { title: 'Accidental Delete', content: 'Important credentials' },
      { created_at: activeDoc.created_at, updated_at: deletedAt, deleted_at: deletedAt }
    )
    await repo.softDeleteNote('note-trashed', trashedDoc)

    expect(await repo.listNotes()).toHaveLength(0)

    const archive = await createEncryptedBackup(vault, [activeDoc])
    const summary = await mergeBackupIntoVault(archive, {
      currentVaultId: vault.vault_id,
      currentVaultKey: vaultKey,
      repo
    })

    expect(summary).toEqual({
      added: 0,
      restored: 1,
      skipped: 0,
      conflictCopies: 0,
      failed: 0
    })
    expect(await repo.listNotes()).toHaveLength(1)
  })

  it('P2-2: rolls back entire restoreBackupReplace transaction if writing a note fails mid-way', async () => {
    const { vault: existingVault, vaultKey: existingKey } = await createVault(
      'ExistingKeep!123',
      FAST_KDF
    )
    await repo.saveVaultMeta(existingVault)
    const existingNote = await encryptNote(existingVault.vault_id, existingKey, 'keep-me', {
      title: 'Existing Note',
      content: 'Must survive failed restore'
    })
    await repo.saveNote(existingNote)

    const { vault: backupVault, vaultKey: backupKey } = await createVault(
      'BackupNew!12345',
      FAST_KDF
    )
    const validBackupNote = await encryptNote(backupVault.vault_id, backupKey, 'b-1', {
      title: 'Valid',
      content: 'Ok'
    })
    const secondBackupNote = await encryptNote(backupVault.vault_id, backupKey, 'b-2', {
      title: 'Will Fail',
      content: 'Bad key'
    })
    const archive = await createEncryptedBackup(backupVault, [validBackupNote, secondBackupNote])
    archive.notes[1] = { ...secondBackupNote, id: undefined as unknown as string }

    await expect(restoreBackupReplace(archive, repo)).rejects.toThrow()

    // Existing vault & note must still be intact (rolled back atomically!)
    const afterVault = await repo.getVaultMeta()
    expect(afterVault?.vault.vault_id).toBe(existingVault.vault_id)
    const afterNote = await repo.getNote('keep-me')
    expect(afterNote).toBeDefined()
  })
})

describe('zero-dependency ZIP archive writer & plaintext escape hatch', () => {
  it('computes standard IEEE 802.3 CRC-32 correctly', () => {
    // Official CRC-32 check value for ASCII "123456789" is 0xCBF43926
    expect(crc32(utf8ToBytes('123456789'))).toBe(0xcbf43926)
  })

  it('builds a valid PKZIP archive with UTF-8 Japanese filenames and plaintext Markdown', () => {
    const zipBytes = buildPlaintextMarkdownZip([
      {
        id: '11111111-2222-3333-4444-555555555555',
        title: 'AWS 本番アカウント',
        content: '- **ID**: `admin`',
        pinned: true,
        created_at: '2026-12-03T10:00:00.000Z',
        updated_at: '2026-12-03T10:05:00.000Z',
        deleted_at: null,
        sync_status: 'dirty'
      }
    ])

    const view = new DataView(zipBytes.buffer)
    // Local file header signature at byte 0: PK\x03\x04
    expect(view.getUint32(0, true)).toBe(0x04034b50)
    // End of Central Directory signature at length - 22: PK\x05\x06
    expect(view.getUint32(zipBytes.length - 22, true)).toBe(0x06054b50)
    // Total entries = 2 (README.txt + 1 note)
    expect(view.getUint16(zipBytes.length - 12, true)).toBe(2)

    // Also verify buildZipArchive directly with custom entry
    const simpleZip = buildZipArchive([{ filename: 'hello.txt', content: 'world' }])
    expect(new DataView(simpleZip.buffer).getUint32(0, true)).toBe(0x04034b50)
  })
})
