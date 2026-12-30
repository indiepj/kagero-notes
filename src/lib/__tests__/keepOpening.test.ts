import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  dryRunVerifyBackup,
  mergeBackupIntoVault,
  parseAndVerifyBackupArchive,
  restoreBackupReplace
} from '@/lib/backup'
import {
  base64ToBytes,
  buildSlotAad,
  createVault,
  decryptNote,
  type EncryptedNoteDocument,
  sha256Hex,
  unlockVaultWithPassword,
  unlockVaultWithRecoveryKey,
  type VaultDocument
} from '@/lib/crypto'
import type { Argon2WorkerRequest, Argon2WorkerResponse } from '@/lib/crypto/argon2.worker'
import { createNoteRepository, KageroNotesDB } from '@/lib/db'
import { runDeltaSync } from '@/lib/sync'
import { InMemoryMockDrive } from '@/lib/sync/__tests__/inMemoryDrive'
import raw from './fixtures/kagero-v1.json?raw'

/*
 * Data saved on 2026-12-31 must open for as long as there is a Kagero. Every other test encrypts and
 * decrypts with the same code, and so would still pass if both changed together and left behind what
 * people have already saved.
 *
 * If a test fails here, the app is wrong, not the data. A new format gets a file of its own beside
 * this one.
 */
const SHA256 = '542b11323b933bfb72bd876dcaecd1dd89805703386bc475db479322b8a90768'

const sample = JSON.parse(raw) as {
  password: string
  recoveryKey: string
  newPassword: string
  texts: { id: string; title: string; content: string; order?: number; deleted_at: string | null }[]
  backup: string
  vaultAfterPasswordChange: VaultDocument
}
const { vault, notes } = JSON.parse(sample.backup) as {
  vault: VaultDocument
  notes: EncryptedNoteDocument[]
}

const opened: KageroNotesDB[] = []
const openDb = (name = `KeepOpening_${crypto.randomUUID()}`) => {
  const db = new KageroNotesDB(name)
  opened.push(db)
  return db
}
afterEach(async () => {
  for (const db of opened.splice(0)) await db.delete()
})

/** What the notes say, in the shape they have in the sample */
async function read(key: CryptoKey, documents: EncryptedNoteDocument[]) {
  const texts = await Promise.all(
    documents.map(async (d) => ({
      id: d.id,
      ...(await decryptNote(key, d)),
      deleted_at: d.deleted_at
    }))
  )
  return texts.sort((a, b) => a.id.localeCompare(b.id))
}

/** The database as the app of that day left it, written without any code of ours */
async function writeOldDatabase(name: string): Promise<void> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 10)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
    request.onupgradeneeded = () => {
      const make = (store: string, keyPath: string, indexes: string[], autoIncrement = false) => {
        const made = request.result.createObjectStore(store, { keyPath, autoIncrement })
        for (const index of indexes) made.createIndex(index, index)
      }
      make('vault_meta', 'id', [])
      make('notes', 'id', ['updated_at', 'deleted_at', 'sync_status'])
      make('note_revisions', 'rev_id', ['note_id', 'saved_at'], true)
      make('app_meta', 'key', [])
    }
  })
  const tx = db.transaction(['vault_meta', 'notes'], 'readwrite')
  tx.objectStore('vault_meta').put({
    id: 'primary',
    vault,
    drive_file_id: null,
    last_synced_md5: null,
    dirty: false
  })
  for (const document of notes) {
    tx.objectStore('notes').put({
      id: document.id,
      document,
      updated_at: document.updated_at,
      deleted_at: document.deleted_at,
      drive_file_id: null,
      base_md5: null,
      sync_status: 'synced'
    })
  }
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

describe('data saved on 2026-12-31 (kagero-v1)', () => {
  it('is still the very same sample', async () => {
    expect(await sha256Hex(raw)).toBe(SHA256)
  })

  it('opens from the device, with the master password and with the recovery key', async () => {
    const name = `KeepOpening_${crypto.randomUUID()}`
    await writeOldDatabase(name)
    const db = openDb(name)
    const saved = await createNoteRepository(db).getVaultMeta()
    const documents = (await db.notes.toArray()).map((n) => n.document)
    if (!saved) throw new Error('the encryption key file is gone')

    const byPassword = await unlockVaultWithPassword(saved.vault, sample.password)
    expect(await read(byPassword, documents)).toEqual(sample.texts)
    const byRecoveryKey = await unlockVaultWithRecoveryKey(saved.vault, sample.recoveryKey)
    expect(await read(byRecoveryKey, documents)).toEqual(sample.texts)
  })

  it('opens from a backup, on an empty device and beside other notes', async () => {
    const archive = await parseAndVerifyBackupArchive(sample.backup)
    for (const credential of [
      { type: 'password', value: sample.password },
      { type: 'recovery', value: sample.recoveryKey }
    ] as const) {
      expect(await dryRunVerifyBackup(archive, credential)).toMatchObject({
        ok: true,
        decryptedCount: sample.texts.length
      })
    }

    const empty = openDb()
    await restoreBackupReplace(archive, createNoteRepository(empty))
    const saved = await empty.vault_meta.get('primary')
    if (!saved) throw new Error('the encryption key file is gone')
    const key = await unlockVaultWithPassword(saved.vault, sample.password)
    const restored = (await empty.notes.toArray()).map((n) => n.document)
    expect(await read(key, restored)).toEqual(sample.texts)

    const other = await createVault('another-one', {
      memoryKib: 1024,
      iterations: 1,
      parallelism: 1
    })
    const used = openDb()
    const repo = createNoteRepository(used)
    await repo.saveVaultMeta(other.vault)
    const summary = await mergeBackupIntoVault(archive, {
      currentVaultId: other.vault.vault_id,
      currentVaultKey: other.vaultKey,
      backupVaultKey: key,
      repo
    })
    expect(summary).toMatchObject({ added: sample.texts.length, failed: 0 })
    const merged = (await used.notes.toArray()).map((n) => n.document)
    expect(await read(other.vaultKey, merged)).toEqual(sample.texts)
  })

  it('opens from Google Drive on a new device, also after the master password was changed', async () => {
    const changed = sample.vaultAfterPasswordChange
    for (const [vaultOnDrive, password] of [
      [vault, sample.password],
      [changed, sample.newPassword]
    ] as const) {
      const drive = new InMemoryMockDrive()
      await drive.createFile('vault.json', JSON.stringify(vaultOnDrive))
      for (const n of notes) await drive.createFile(`note_${n.id}.json`, JSON.stringify(n))

      const db = openDb()
      const repo = createNoteRepository(db)
      expect(await runDeltaSync({ drive, repo, vaultKey: null })).toMatchObject({
        status: 'ok',
        vaultPulled: true,
        notesDownloaded: notes.length
      })
      const saved = await repo.getVaultMeta()
      if (!saved) throw new Error('the encryption key file is gone')
      const documents = (await db.notes.toArray()).map((n) => n.document)
      const byPassword = await unlockVaultWithPassword(saved.vault, password)
      expect(await read(byPassword, documents)).toEqual(sample.texts)
      const byRecoveryKey = await unlockVaultWithRecoveryKey(saved.vault, sample.recoveryKey)
      expect(await read(byRecoveryKey, documents)).toEqual(sample.texts)
    }
    await expect(unlockVaultWithPassword(changed, sample.password)).rejects.toThrow()
  })

  it('opens with the worker that does the Argon2id in a browser', async () => {
    const slot = vault.slots.password
    const params = {
      memoryKib: slot.memory_kib,
      iterations: slot.iterations,
      parallelism: slot.parallelism
    }
    const answer = new Promise<Argon2WorkerResponse>((resolve) => {
      vi.spyOn(self, 'postMessage').mockImplementation(resolve)
    })
    vi.resetModules()
    await import('@/lib/crypto/argon2.worker')
    const request: Argon2WorkerRequest = {
      id: 1,
      password: sample.password,
      salt: base64ToBytes(slot.salt),
      ...params
    }
    self.onmessage?.(new MessageEvent('message', { data: request }))
    const { derivedKey, error } = await answer
    vi.restoreAllMocks()
    self.onmessage = null
    if (!derivedKey) throw new Error(error)

    // The same key as without the worker, which the tests above open the sample with
    const kek = await crypto.subtle.importKey('raw', new Uint8Array(derivedKey), 'AES-GCM', false, [
      'decrypt'
    ])
    const rawKey = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: base64ToBytes(slot.iv),
        additionalData: buildSlotAad(vault.vault_id, 'password', vault.schema_version)
      },
      kek,
      base64ToBytes(slot.wrapped_key)
    )
    expect(rawKey.byteLength).toBe(32)
  })

  it('stays shut to anything that is off by one letter', async () => {
    await expect(unlockVaultWithPassword(vault, `${sample.password}x`)).rejects.toThrow()
    const last = sample.recoveryKey.at(-1) === '0' ? '1' : '0'
    await expect(
      unlockVaultWithRecoveryKey(vault, sample.recoveryKey.slice(0, -1) + last)
    ).rejects.toThrow()
    await expect(
      parseAndVerifyBackupArchive(sample.backup.replace('2026-12-31T', '2026-12-30T'))
    ).rejects.toThrow()

    const key = await unlockVaultWithPassword(vault, sample.password)
    const [note] = notes
    const { ciphertext } = note.payload
    const altered = (ciphertext[0] === 'A' ? 'B' : 'A') + ciphertext.slice(1)
    await expect(
      decryptNote(key, { ...note, payload: { ...note.payload, ciphertext: altered } })
    ).rejects.toThrow()
  })
})
