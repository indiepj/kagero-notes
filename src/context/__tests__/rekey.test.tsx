import 'fake-indexeddb/auto'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeLocks } from '@/lib/__tests__/fakeLocks'
import { type Argon2idParams, createVault, decryptNote, encryptNote } from '@/lib/crypto'
import { db, noteRepository } from '@/lib/db'
import { InMemoryMockDrive } from '@/lib/sync/__tests__/inMemoryDrive'
import { ToastProvider } from '../ToastContext'
import { useVault, VaultProvider } from '../VaultContext'
import { RekeyCloudError } from '../vaultErrors'

const FAST: Argon2idParams = { memoryKib: 1024, iterations: 1, parallelism: 1 }
let drive: InMemoryMockDrive

vi.mock('@/lib/sync', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sync')>()),
  checkGoogleConnectionStatus: vi.fn(async () => true),
  createHttpDriveClient: () => drive
}))

type Vault = ReturnType<typeof useVault>

function Capture({ into }: { into: { now: Vault } }) {
  into.now = useVault()
  return null
}

/** A tab of its own, with the vault open */
async function openTab(password: string, status = 'ok'): Promise<{ readonly now: Vault }> {
  const tab: { now: Vault } = { now: null as never }
  render(
    <ToastProvider>
      <VaultProvider>
        <Capture into={tab} />
      </VaultProvider>
    </ToastProvider>
  )
  await waitFor(() => expect(tab.now?.isBooting).toBe(false))
  await act(async () => await tab.now.unlockWithPassword(password))
  // Opening it starts a sync of its own
  await waitFor(async () => expect((await tab.now.syncNow()).status).toBe(status))
  return tab
}

describe('replacing the key while Google Drive is connected', () => {
  beforeEach(async () => {
    const locks = createFakeLocks()
    vi.stubGlobal(
      'navigator',
      new Proxy(navigator, {
        get: (target, key) => (key === 'locks' ? locks : Reflect.get(target, key, target))
      })
    )
    await db.delete()
    await db.open()
    drive = new InMemoryMockDrive()
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  async function setUp() {
    const old = await createVault('OldPass!1234', FAST)
    await noteRepository.saveVaultMeta(old.vault, { dirty: true })
    await noteRepository.saveNote(
      await encryptNote(old.vault.vault_id, old.vaultKey, 'a', { title: 'A', content: 'one' })
    )
    const tab = await openTab('OldPass!1234')
    expect(await drive.listAppDataFiles()).toHaveLength(2)
    return { old, tab, next: await createVault('NewPass!1234', FAST) }
  }

  const notesOnDrive = async () => {
    const files = (await drive.listAppDataFiles()).filter(({ name }) => name !== 'vault.json')
    return await Promise.all(files.map(async ({ id }) => JSON.parse(await drive.downloadFile(id))))
  }

  it('leaves only the new key and the notes under it on Google Drive', async () => {
    const { old, tab, next } = await setUp()
    await act(async () => expect(await tab.now.commitRekey(next)).toBe(1))

    const files = await drive.listAppDataFiles()
    const [vault] = files.filter(({ name }) => name === 'vault.json')
    expect(JSON.parse(await drive.downloadFile(vault.id)).vault_id).toBe(next.vault.vault_id)
    expect(await drive.listRevisions(vault.id)).toHaveLength(1)
    const [note, ...rest] = await notesOnDrive()
    expect(rest).toEqual([])
    expect((await decryptNote(next.vaultKey, note)).content).toBe('one')
    await expect(decryptNote(old.vaultKey, note)).rejects.toThrow()

    // The tab goes on with the new key
    expect(tab.now.notes.map(({ content }) => content)).toEqual(['one'])
    await act(async () => void (await tab.now.saveNote({ title: 'B', content: 'two' })))
    await act(async () => expect((await tab.now.syncNow()).status).toBe('ok'))
    expect(await notesOnDrive()).toHaveLength(2)
  })

  it('says so when Google Drive fails half way, and can finish from the list', async () => {
    const { old, tab, next } = await setUp()
    const failing = vi.spyOn(drive, 'deleteFile').mockRejectedValue(new Error('503'))
    await act(async () => {
      await expect(tab.now.commitRekey(next)).rejects.toBeInstanceOf(RekeyCloudError)
    })
    failing.mockRestore()

    expect((await noteRepository.getVaultMeta())?.vault.vault_id).toBe(next.vault.vault_id)
    await waitFor(() => expect(tab.now.vaultMismatch).toBeTruthy())
    expect(tab.now.notes).toHaveLength(1)
    await act(async () => await tab.now.overwriteCloudVaultWithLocal(old.vault.vault_id))
    const [note] = await notesOnDrive()
    expect((await decryptNote(next.vaultKey, note)).content).toBe('one')
  })

  it('stops on another device, which can then switch to what is on Google Drive', async () => {
    const { old, tab, next } = await setUp()
    await act(async () => void (await tab.now.commitRekey(next)))
    cleanup()

    // The other device still has the old key, a note, and one that was never synced
    await noteRepository.replaceAllData(old.vault, [
      await encryptNote(old.vault.vault_id, old.vaultKey, 'a', { title: 'A', content: 'one' }),
      await encryptNote(old.vault.vault_id, old.vaultKey, 'z', { title: 'Z', content: 'unsent' })
    ])
    const other = await openTab('OldPass!1234', 'vault_mismatch')
    expect(other.now.vaultMismatch).toBeTruthy()
    expect(other.now.notes).toHaveLength(2)
    expect(await notesOnDrive()).toHaveLength(1)

    await act(async () => await other.now.adoptCloudVault())
    expect(other.now.isUnlocked).toBe(false)
    expect(other.now.vaultMismatch).toBeNull()
    await expect(other.now.unlockWithPassword('OldPass!1234')).rejects.toThrow()
    await act(async () => await other.now.unlockWithPassword('NewPass!1234'))
    expect(other.now.notes.map(({ content }) => content)).toEqual(['one'])
  })

  it('changes nothing when what is on Google Drive cannot be fetched first', async () => {
    const { old, tab, next } = await setUp()
    vi.spyOn(drive, 'listAppDataFiles').mockRejectedValueOnce(new Error('offline'))
    await act(async () => {
      await expect(tab.now.commitRekey(next)).rejects.toThrow()
    })
    expect((await noteRepository.getVaultMeta())?.vault.vault_id).toBe(old.vault.vault_id)
  })

  it('locks another tab that still has the old key, before it can sync with it', async () => {
    const { tab, next } = await setUp()
    const other = await openTab('OldPass!1234')
    await act(async () => void (await tab.now.commitRekey(next)))

    await act(async () => {
      await expect(other.now.saveNote({ title: 'late', content: '' })).rejects.toThrow(/別のタブ/)
      await other.now.syncNow()
    })
    expect(other.now.isUnlocked).toBe(false)
    expect(other.now.notes).toEqual([])
    await act(async () => await other.now.unlockWithPassword('NewPass!1234'))
    expect(other.now.notes.map(({ content }) => content)).toEqual(['one'])
    expect(await notesOnDrive()).toHaveLength(1)
  })
})
