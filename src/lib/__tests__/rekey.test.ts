import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  type Argon2idParams,
  changeMasterPassword,
  createVault,
  decryptNote,
  encryptNote,
  unlockVaultWithPassword,
  unlockVaultWithRecoveryKey
} from '@/lib/crypto'
import { createNoteRepository, KageroNotesDB } from '@/lib/db'
import { rekeyVault } from '../rekey'

const FAST: Argon2idParams = { memoryKib: 1024, iterations: 1, parallelism: 1 }
let repo: ReturnType<typeof createNoteRepository>
let count = 0

async function setUp() {
  const old = await createVault('OldPass!1234', FAST)
  await repo.saveVaultMeta(old.vault, { drive_file_id: 'drive-vault', dirty: false })
  const write = async (id: string, content: string, deleted_at: string | null = null) =>
    await repo.saveNote(
      await encryptNote(
        old.vault.vault_id,
        old.vaultKey,
        id,
        { title: id, content, order: 3 },
        {
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-02T00:00:00.000Z',
          deleted_at
        }
      ),
      { sync_status: 'synced', drive_file_id: `drive-${id}` }
    )
  await write('a', 'first')
  await write('a', 'second')
  await write('b', 'thrown away', '2026-01-03T00:00:00.000Z')
  return { old, write, next: await createVault('NewPass!1234', FAST) }
}

describe('rekeyVault', () => {
  beforeEach(() => {
    repo = createNoteRepository(new KageroNotesDB(`rekey-${count++}`))
  })

  it('leaves nothing that the old key opens, and loses nothing', async () => {
    const { old, next } = await setUp()
    expect(await rekeyVault(old.vaultKey, next, repo)).toBe(2)

    const meta = await repo.getVaultMeta()
    expect(meta).toMatchObject({ vault: next.vault, drive_file_id: null, dirty: true })
    const vaultKey = await unlockVaultWithPassword(meta!.vault, 'NewPass!1234')
    await expect(unlockVaultWithRecoveryKey(meta!.vault, next.recoveryKey)).resolves.toBeTruthy()
    await expect(unlockVaultWithPassword(meta!.vault, 'OldPass!1234')).rejects.toThrow()

    const [a, b] = await repo.listNotes({ includeDeleted: true })
    expect(await decryptNote(vaultKey, a.document)).toMatchObject({ content: 'second', order: 3 })
    expect(a).toMatchObject({ sync_status: 'dirty', drive_file_id: null })
    expect(a.document).toMatchObject({
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-02T00:00:00.000Z'
    })
    expect(b.deleted_at).toBe('2026-01-03T00:00:00.000Z')

    const revisions = await repo.listRevisions('a')
    expect(await decryptNote(vaultKey, revisions[0].document)).toMatchObject({ content: 'first' })
    for (const { document } of [a, b, ...revisions]) {
      await expect(decryptNote(old.vaultKey, document)).rejects.toThrow()
    }
  })

  it('is what a new password alone does not do: the old key still opens what comes later', async () => {
    const { old } = await setUp()
    const key = await unlockVaultWithPassword(old.vault, 'OldPass!1234', { extractable: true })
    const changed = await changeMasterPassword(old.vault, key, 'NewPass!1234', FAST)
    const vaultKey = await unlockVaultWithPassword(changed, 'NewPass!1234')
    const later = await encryptNote(changed.vault_id, vaultKey, 'c', {
      title: '',
      content: 'later'
    })
    expect((await decryptNote(old.vaultKey, later)).content).toBe('later')
  })

  it('takes in a note saved while the others were being encrypted', async () => {
    const { old, next, write } = await setUp()
    let interrupted = false
    const busy = {
      ...repo,
      listAllRevisions: async () => {
        if (!interrupted) {
          interrupted = true
          await write('a', 'third')
        }
        return await repo.listAllRevisions()
      }
    }
    await rekeyVault(old.vaultKey, next, busy)
    const a = await repo.getNote('a')
    expect((await decryptNote(next.vaultKey, a!.document)).content).toBe('third')
  })

  it('changes nothing when a note cannot be read', async () => {
    const { old, next } = await setUp()
    const other = await createVault('Other!12345', FAST)
    await repo.saveNote(
      await encryptNote(old.vault.vault_id, other.vaultKey, 'x', { title: '', content: '' })
    )
    await expect(rekeyVault(old.vaultKey, next, repo)).rejects.toThrow(/開けないメモが1件/)
    expect((await repo.getVaultMeta())?.vault).toEqual(old.vault)
  })

  it('refuses what another tab still writes with the old key', async () => {
    const { old, next, write } = await setUp()
    const before = (await repo.getNote('a'))!.document
    await rekeyVault(old.vaultKey, next, repo)
    await expect(write('a', 'late')).rejects.toThrow(/別のタブ/)
    await expect(repo.saveNotePosition(before, before)).rejects.toThrow(/別のタブ/)
    await expect(
      repo.softDeleteNote('a', { ...before, deleted_at: before.updated_at })
    ).rejects.toThrow(/別のタブ/)
    await expect(repo.restoreNote('b', before)).rejects.toThrow(/別のタブ/)
  })
})
