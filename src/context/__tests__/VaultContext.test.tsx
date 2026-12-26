import 'fake-indexeddb/auto'
import { act, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '../ToastContext'
import { useVault, VaultProvider } from '../VaultContext'
import { VaultStaleError } from '../vaultErrors'

type VaultCtx = ReturnType<typeof useVault>

import { createFakeLocks } from '@/lib/__tests__/fakeLocks'
import {
  type Argon2idParams,
  changeMasterPassword,
  checkVaultSeal,
  createVault,
  type EncryptedNoteDocument,
  encryptNote,
  sealVault,
  unlockVaultWithPassword,
  type VaultDocument
} from '@/lib/crypto'
import { createNoteRepository, db, KageroNotesDB, noteRepository } from '@/lib/db'
import { runDeltaSync } from '@/lib/sync'

const fakeLocks = createFakeLocks()

const mockDriveClient = {
  listAppDataFiles: vi.fn(),
  downloadFile: vi.fn(),
  createFile: vi.fn(),
  updateFile: vi.fn(),
  deleteFile: vi.fn(),
  listRevisions: vi.fn(),
  downloadRevision: vi.fn()
}

vi.mock('@/lib/sync', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/sync')>()
  return {
    ...actual,
    checkGoogleConnectionStatus: vi.fn().mockResolvedValue(false),
    disconnectGoogleDrive: vi.fn().mockResolvedValue(undefined),
    createHttpDriveClient: vi.fn(() => mockDriveClient)
  }
})

const FAST_KDF: Argon2idParams = {
  memoryKib: 1024,
  iterations: 1,
  parallelism: 1
}

function CaptureVault({ onValue }: { onValue: (value: VaultCtx) => void }) {
  const value = useVault()
  onValue(value)
  return null
}

describe('VaultContext R-1: post-unlock error isolation', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })

  afterEach(async () => {
    await db.close()
  })

  it('R-1: unlocks vault without throwing when a corrupt note exists, marking only that note with decryptionError', async () => {
    const password = 'UnlockTestPass!12'
    const { vault, vaultKey } = await createVault(password, FAST_KDF)
    await noteRepository.saveVaultMeta(vault, { dirty: false })

    const goodDoc = await encryptNote(vault.vault_id, vaultKey, 'good-note', {
      title: 'Good Note',
      content: 'Valid content'
    })
    await noteRepository.saveNote(goodDoc, { skipSnapshot: true, sync_status: 'synced' })

    const corruptDoc: EncryptedNoteDocument = {
      schema_version: 1,
      vault_id: vault.vault_id,
      id: 'corrupt-note',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      deleted_at: null,
      wrapped_note_key: goodDoc.wrapped_note_key,
      payload: {
        iv: goodDoc.payload.iv,
        ciphertext: btoa('definitely-corrupted-ciphertext')
      }
    }
    await noteRepository.saveNote(corruptDoc, { skipSnapshot: true, sync_status: 'synced' })

    let latest: VaultCtx | null = null
    render(
      <ToastProvider>
        <VaultProvider>
          <CaptureVault onValue={(v) => (latest = v)} />
        </VaultProvider>
      </ToastProvider>
    )

    await waitFor(() => {
      expect(latest?.isBooting).toBe(false)
    })

    await act(async () => {
      await latest!.unlockWithPassword(password)
    })

    await waitFor(() => {
      expect(latest?.isUnlocked).toBe(true)
      expect(latest?.notes).toHaveLength(2)
    })

    const good = latest!.notes.find((n) => n.id === 'good-note')
    const corrupt = latest!.notes.find((n) => n.id === 'corrupt-note')

    expect(good?.decryptionError).toBeFalsy()
    expect(good?.title).toBe('Good Note')
    expect(corrupt?.decryptionError).toBe(true)

    const storedCorrupt = await noteRepository.getNote('corrupt-note')
    expect(storedCorrupt?.document.schema_version).toBe(1)
  })

  it('keeps the list order through adding, moving, saving, restoring and locking', async () => {
    const password = 'OrderTestPass!12'
    const { vault, vaultKey } = await createVault(password, FAST_KDF)
    await noteRepository.saveVaultMeta(vault, { dirty: false })
    // Written before positions existed: they count as placed when created
    for (const [id, day] of [
      ['n1', '01'],
      ['n2', '02'],
      ['n3', '03']
    ] as const) {
      const created_at = `2026-01-${day}T00:00:00.000Z`
      const doc = await encryptNote(
        vault.vault_id,
        vaultKey,
        id,
        { title: id, content: `text ${id}`, pinned: id === 'n1' },
        { created_at, updated_at: created_at, deleted_at: null }
      )
      await noteRepository.saveNote(doc, { sync_status: 'synced' })
    }

    let latest: VaultCtx | null = null
    render(
      <ToastProvider>
        <VaultProvider>
          <CaptureVault onValue={(v) => (latest = v)} />
        </VaultProvider>
      </ToastProvider>
    )
    await waitFor(() => expect(latest?.isBooting).toBe(false))
    await act(async () => latest!.unlockWithPassword(password))
    const order = () => latest!.notes.map((n) => n.title)
    expect(order()).toEqual(['n3', 'n2', 'n1'])

    let added = ''
    await act(async () => {
      added = (await latest!.saveNote({ title: 'new', content: 'x' })).id
    })
    expect(order()).toEqual(['new', 'n3', 'n2', 'n1'])

    // Two moves at once run one after the other
    await act(async () => {
      await Promise.all([latest!.moveNote('n1', 1), latest!.moveNote('n3', 0)])
    })
    expect(order()).toEqual(['n3', 'new', 'n1', 'n2'])
    const moved = await noteRepository.getNote('n1')
    expect(moved?.updated_at).toBe('2026-01-01T00:00:00.000Z')
    expect(await noteRepository.listRevisions('n1')).toHaveLength(0)

    // Saving the text neither moves the note nor drops what the payload already held
    await act(async () => void (await latest!.saveNote({ id: 'n1', title: 'n1', content: 'y' })))
    expect(order()).toEqual(['n3', 'new', 'n1', 'n2'])
    expect(latest!.notes.find((n) => n.id === 'n1')?.pinned).toBe(true)

    await act(async () => latest!.softDeleteNote('n2'))
    await act(async () => latest!.restoreNote('n2'))
    expect(order()).toEqual(['n2', 'n3', 'new', 'n1'])

    // The history holds what was there before the edit, and nothing for the trip to the trash
    expect(await latest!.loadNoteRevisions('n2')).toEqual([])
    expect((await latest!.loadNoteRevisions('n1')).map((r) => r.payload.content)).toEqual([
      'text n1'
    ])
    // A database from an earlier version may hold a copy that says the same as the note
    const n2 = (await noteRepository.getNote('n2'))!
    await noteRepository.saveNote(n2.document, { snapshotReason: 'before_delete' })
    expect(await noteRepository.listRevisions('n2')).toHaveLength(1)
    expect(await latest!.loadNoteRevisions('n2')).toEqual([])

    // A new note goes above one that was moved to the top a moment ago
    await act(async () => latest!.moveNote('n1', 0))
    await act(async () => void (await latest!.saveNote({ title: 'top', content: 'z' })))
    expect(order()).toEqual(['top', 'n1', 'n2', 'n3', 'new'])

    // A save that ends after locking is stored, but its text does not come back into memory
    await act(async () => {
      const late = latest!.saveNote({ id: added, title: 'new', content: 'last words' })
      latest!.lockVault()
      await late
    })
    expect(latest!.notes).toHaveLength(0)
    await act(async () => latest!.unlockWithPassword(password))
    expect(order()).toEqual(['top', 'n1', 'n2', 'n3', 'new'])
    expect(latest!.notes.find((n) => n.id === added)?.content).toBe('last words')
  })

  it('P1-3: restoreDriveVaultRevision bumps version to currentRemote.version + 1 and rejects mismatched vault_id', async () => {
    const { vault: v1Vault, vaultKey } = await createVault('VaultRevPass!123', FAST_KDF)
    const currentRemoteVault = await sealVault(
      { ...v1Vault, version: 3, updated_at: '2026-12-14T00:00:00.000Z' },
      vaultKey
    )
    await noteRepository.saveVaultMeta(currentRemoteVault, { dirty: false })

    let uploadedPayload = ''
    mockDriveClient.listAppDataFiles.mockResolvedValue([
      { id: 'vault-file-1', name: 'vault.json', modifiedTime: '2026-12-14T00:00:00.000Z' }
    ])
    mockDriveClient.downloadFile.mockResolvedValue(JSON.stringify(currentRemoteVault))
    mockDriveClient.downloadRevision.mockResolvedValueOnce(JSON.stringify(v1Vault))
    mockDriveClient.updateFile.mockImplementation(async (_id: string, body: string) => {
      uploadedPayload = body
      return {
        id: 'vault-file-1',
        name: 'vault.json',
        md5Checksum: 'md5-new',
        modifiedTime: new Date().toISOString()
      }
    })

    let latest: VaultCtx | null = null
    render(
      <ToastProvider>
        <VaultProvider>
          <CaptureVault onValue={(v) => (latest = v)} />
        </VaultProvider>
      </ToastProvider>
    )

    await waitFor(() => {
      expect(latest?.isBooting).toBe(false)
    })

    await act(() => latest!.unlockWithPassword('VaultRevPass!123'))
    await act(async () => {
      await latest!.restoreDriveVaultRevision('rev-1')
    })

    const uploadedVault = JSON.parse(uploadedPayload)
    expect(uploadedVault.version).toBe(4)
    expect(uploadedVault.vault_id).toBe(v1Vault.vault_id)
    expect(await checkVaultSeal(uploadedVault, vaultKey)).toBe('valid')

    // Going back locks the vault; without the key nothing can be vouched for
    await expect(latest!.restoreDriveVaultRevision('rev-1')).rejects.toThrow(/ロック/)
    await act(() => latest!.unlockWithPassword('VaultRevPass!123'))

    // Mismatched vault_id revision must be rejected
    const foreignVault = { ...v1Vault, vault_id: 'different-vault-id' }
    mockDriveClient.downloadRevision.mockResolvedValueOnce(JSON.stringify(foreignVault))
    await expect(latest!.restoreDriveVaultRevision('rev-foreign')).rejects.toThrow()

    // So must one whose slots were changed by someone without the key
    const forged = { ...v1Vault, version: 9 }
    mockDriveClient.downloadRevision.mockResolvedValueOnce(JSON.stringify(forged))
    await expect(latest!.restoreDriveVaultRevision('rev-forged')).rejects.toThrow(/壊れている/)
  })

  it('R-10: restoreDriveVaultRevision updates both slot updated_at timestamps so dirty device merge preserves restored slots', async () => {
    const oldPassword = 'OriginalV1Pass!1'
    const { vault: v1Vault, vaultKey } = await createVault(oldPassword, FAST_KDF, {
      extractable: true
    })
    await new Promise((r) => setTimeout(r, 10))
    const dirtyB = await changeMasterPassword(v1Vault, vaultKey, 'DirtyBPass!12345', FAST_KDF)
    await new Promise((r) => setTimeout(r, 10))

    const currentRemoteVault = await sealVault({ ...dirtyB, version: 3 }, vaultKey)
    await noteRepository.saveVaultMeta(currentRemoteVault, { dirty: false })

    let driveVaultJson = JSON.stringify(currentRemoteVault)
    mockDriveClient.listAppDataFiles.mockImplementation(async () => [
      {
        id: 'vault-file-1',
        name: 'vault.json',
        md5Checksum: `md5-${driveVaultJson.length}-${JSON.parse(driveVaultJson).version}`,
        modifiedTime: new Date().toISOString()
      }
    ])
    mockDriveClient.downloadFile.mockImplementation(async () => driveVaultJson)
    mockDriveClient.downloadRevision.mockResolvedValueOnce(JSON.stringify(v1Vault))
    mockDriveClient.updateFile.mockImplementation(async (_id: string, body: string) => {
      driveVaultJson = body
      return {
        id: 'vault-file-1',
        name: 'vault.json',
        md5Checksum: `md5-${body.length}-${JSON.parse(body).version}`,
        modifiedTime: new Date().toISOString()
      }
    })

    let latest: VaultCtx | null = null
    render(
      <ToastProvider>
        <VaultProvider>
          <CaptureVault onValue={(v) => (latest = v)} />
        </VaultProvider>
      </ToastProvider>
    )

    await waitFor(() => {
      expect(latest?.isBooting).toBe(false)
    })

    await act(() => latest!.unlockWithPassword('DirtyBPass!12345'))
    await act(async () => {
      await latest!.restoreDriveVaultRevision('rev-v1')
    })

    // Now Device B (with an older dirty password change) syncs against Drive
    const dbB = new KageroNotesDB(`test-r10-b-${crypto.randomUUID()}`)
    const repoB = createNoteRepository(dbB)
    try {
      await repoB.saveVaultMeta(dirtyB, {
        drive_file_id: 'vault-file-1',
        last_synced_md5: 'old-md5',
        dirty: true
      })
      const syncRes = await runDeltaSync({ drive: mockDriveClient, repo: repoB, vaultKey })
      expect(syncRes.status).toBe('ok')

      const finalVault = (await repoB.getVaultMeta())!.vault
      // Restored v1 password slot must win over Device B's pre-restoration dirty change!
      await expect(unlockVaultWithPassword(finalVault, oldPassword)).resolves.toBeDefined()
    } finally {
      await dbB.delete()
    }
  })

  it('R-13: keeps vault unlocked and does not throw if post-unlock tasks fail after password verification succeeds', async () => {
    const password = 'PostUnlockFail!1'
    const { vault } = await createVault(password, FAST_KDF)
    await noteRepository.saveVaultMeta(vault, { dirty: false })

    // Simulate IndexedDB failure during post-unlock applyPendingSoftDeletes (2nd listNotes call)
    const origListNotes = noteRepository.listNotes
    let callCount = 0
    const listNotesSpy = vi.spyOn(noteRepository, 'listNotes').mockImplementation(async (opts) => {
      callCount++
      if (callCount === 2) {
        throw new Error('QuotaExceededError')
      }
      return origListNotes(opts)
    })

    let latest: VaultCtx | null = null
    render(
      <ToastProvider>
        <VaultProvider>
          <CaptureVault onValue={(v) => (latest = v)} />
        </VaultProvider>
      </ToastProvider>
    )

    await waitFor(() => {
      expect(latest?.isBooting).toBe(false)
    })

    try {
      await act(async () => {
        await expect(latest!.unlockWithPassword(password)).resolves.toBeUndefined()
      })
      await waitFor(() => {
        expect(latest?.isUnlocked).toBe(true)
      })
    } finally {
      listNotesSpy.mockRestore()
    }
  })

  it('rejects stale commitPasswordChange when vault version changed in IndexedDB', async () => {
    const password = 'StaleCommitPass!1'
    const { vault } = await createVault(password, FAST_KDF)
    await noteRepository.saveVaultMeta(vault, { dirty: false })

    let latest: VaultCtx | null = null
    render(
      <ToastProvider>
        <VaultProvider>
          <CaptureVault onValue={(v) => (latest = v)} />
        </VaultProvider>
      </ToastProvider>
    )

    await waitFor(() => {
      expect(latest?.isBooting).toBe(false)
    })

    await act(async () => {
      await latest!.unlockWithPassword(password)
    })

    let prepared!: { nextVault: VaultDocument; sessionKey: CryptoKey }
    await act(async () => {
      const verified = await latest!.verifyCurrentPassword(password)
      prepared = await latest!.prepareNewPassword(
        verified.vault,
        verified.extractableKey,
        'NewStalePass!234'
      )
    })

    // Simulate a background sync advancing vault version to 2
    const syncedVault: VaultDocument = { ...vault, version: 2 }
    await noteRepository.saveVaultMeta(syncedVault, { dirty: false })

    await expect(
      latest!.commitPasswordChange(prepared.nextVault, prepared.sessionKey)
    ).rejects.toBeInstanceOf(VaultStaleError)

    const stored = await noteRepository.getVaultMeta()
    expect(stored?.vault.version).toBe(2)
    expect(stored?.vault.slots.password.wrapped_key).toBe(vault.slots.password.wrapped_key)
  })

  it('resetLocalDeviceData clears IndexedDB tables, localStorage sort pref, and resets vault state', async () => {
    const store = new Map<string, string>()
    const mockLocalStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value)
      },
      removeItem: (key: string) => {
        store.delete(key)
      }
    }
    vi.stubGlobal('localStorage', mockLocalStorage)

    try {
      const password = 'ResetDevicePass!1'
      const { vault, vaultKey } = await createVault(password, FAST_KDF)
      await noteRepository.saveVaultMeta(vault, { dirty: false })
      const noteDoc = await encryptNote(vault.vault_id, vaultKey, 'note-to-clear', {
        title: 'Secret',
        content: 'Will be wiped locally'
      })
      await noteRepository.saveNote(noteDoc, { skipSnapshot: true, sync_status: 'synced' })
      await noteRepository.setAppMeta('last_sync_at', '2026-12-21T00:00:00.000Z')
      localStorage.setItem('kagero_notes_sort_pref', 'created_desc')

      let latest: VaultCtx | null = null
      render(
        <ToastProvider>
          <VaultProvider>
            <CaptureVault onValue={(v) => (latest = v)} />
          </VaultProvider>
        </ToastProvider>
      )

      await waitFor(() => {
        expect(latest?.isBooting).toBe(false)
      })

      await act(async () => {
        await latest!.unlockWithPassword(password)
      })

      expect(latest!.hasVault).toBe(true)
      expect(latest!.isUnlocked).toBe(true)

      await act(async () => {
        await latest!.resetLocalDeviceData()
      })

      expect(await noteRepository.getVaultMeta()).toBeUndefined()
      expect(await noteRepository.listNotes({ includeDeleted: true })).toEqual([])
      expect(await noteRepository.getAppMeta('last_sync_at')).toBeNull()
      expect(localStorage.getItem('kagero_notes_sort_pref')).toBeNull()
      expect(latest!.hasVault).toBe(false)
      expect(latest!.isUnlocked).toBe(false)
      expect(latest!.notes).toEqual([])
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('adoptCloudVault refuses to wipe local data while offline', async () => {
    const { vault } = await createVault('LocalPass!1234', FAST_KDF)
    await noteRepository.saveVaultMeta(vault, { dirty: true })
    let latest: VaultCtx | null = null
    render(
      <ToastProvider>
        <VaultProvider>
          <CaptureVault onValue={(v) => (latest = v)} />
        </VaultProvider>
      </ToastProvider>
    )
    await waitFor(() => expect(latest?.isBooting).toBe(false))

    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    try {
      await expect(latest!.adoptCloudVault()).rejects.toThrow(/オフライン/)
    } finally {
      onLine.mockRestore()
    }
    expect((await noteRepository.getVaultMeta())?.vault.vault_id).toBe(vault.vault_id)
  })

  it('two tabs syncing at once upload a single vault.json and keep the note out of the trash', async () => {
    vi.stubGlobal(
      'navigator',
      new Proxy(navigator, {
        get: (target, key) => (key === 'locks' ? fakeLocks : Reflect.get(target, key, target))
      })
    )
    const { vault, vaultKey } = await createVault('LocalPass!1234', FAST_KDF)
    await noteRepository.saveVaultMeta(vault, { dirty: true })
    await noteRepository.saveNote(
      await encryptNote(vault.vault_id, vaultKey, 'n1', { title: 'n1', content: 'n1' })
    )
    const files: { id: string; name: string; modifiedTime: string; md5Checksum: string }[] = []
    let lists = 0
    mockDriveClient.listAppDataFiles.mockImplementation(async () => {
      const snapshot = [...files]
      // The first tab's listing answers slowly, leaving room for the other tab to overtake it
      if (lists++ === 0) await new Promise((r) => setTimeout(r, 80))
      return snapshot
    })
    mockDriveClient.downloadFile.mockResolvedValue(JSON.stringify(vault))
    mockDriveClient.createFile.mockImplementation(async (name: string) => {
      const meta = {
        id: `f${files.length}`,
        name,
        modifiedTime: '2026-12-21T00:00:00.000Z',
        md5Checksum: `md5-${name}`
      }
      files.push(meta)
      return meta
    })

    const tabs: (VaultCtx | null)[] = [null, null]
    for (const i of [0, 1]) {
      render(
        <ToastProvider>
          <VaultProvider>
            <CaptureVault onValue={(v) => (tabs[i] = v)} />
          </VaultProvider>
        </ToastProvider>
      )
    }
    await waitFor(() => expect(tabs.every((t) => t && !t.isBooting)).toBe(true))

    try {
      await act(async () => {
        const outcomes = await Promise.all(tabs.map((t) => t!.syncNow()))
        expect(outcomes.map((o) => o.status)).toEqual(['ok', 'ok'])
      })
    } finally {
      vi.unstubAllGlobals()
    }
    expect(files.map((f) => f.name).sort()).toEqual(['note_n1.json', 'vault.json'])
    expect((await noteRepository.getNote('n1'))?.pending_soft_delete).toBeFalsy()
    expect((await noteRepository.getNote('n1'))?.deleted_at).toBeNull()
  })

  it('overwriteCloudVaultWithLocal deletes remote mismatched vault and uploads local vault', async () => {
    const { vault: localVault, vaultKey: localKey } = await createVault('LocalPass!1234', FAST_KDF)
    const localNote = await encryptNote(localVault.vault_id, localKey, 'local-note', {
      title: 'Keep Local',
      content: 'Upload me'
    })
    await noteRepository.saveVaultMeta(localVault, { dirty: true })
    await noteRepository.saveNote(localNote, { skipSnapshot: true, sync_status: 'dirty' })

    const { vault: remoteVault, vaultKey: remoteKey } = await createVault(
      'RemotePass!123',
      FAST_KDF
    )
    const remoteNote = await encryptNote(remoteVault.vault_id, remoteKey, 'old-remote-note', {
      title: 'Old Remote',
      content: 'Delete me'
    })

    const deletedIds: string[] = []
    const files = new Map<string, { name: string; content: string; md5Checksum: string }>([
      [
        'remote-vault-id',
        { name: 'vault.json', content: JSON.stringify(remoteVault), md5Checksum: 'm1' }
      ],
      [
        'remote-note-id',
        {
          name: 'note_old-remote-note.json',
          content: JSON.stringify(remoteNote),
          md5Checksum: 'm2'
        }
      ]
    ])
    mockDriveClient.listAppDataFiles.mockImplementation(async () =>
      Array.from(files.entries()).map(([id, f]) => ({
        id,
        name: f.name,
        modifiedTime: '2026-12-21T00:00:00.000Z',
        md5Checksum: f.md5Checksum
      }))
    )
    mockDriveClient.downloadFile.mockImplementation(async (id: string) => files.get(id)!.content)
    mockDriveClient.deleteFile.mockImplementation(async (id: string) => {
      deletedIds.push(id)
      files.delete(id)
    })
    mockDriveClient.createFile.mockImplementation(async (name: string, content: string) => {
      const id = `new-${name}`
      files.set(id, { name, content, md5Checksum: `md5-${name}` })
      return {
        id,
        name,
        modifiedTime: '2026-12-21T00:01:00.000Z',
        md5Checksum: `md5-${name}`
      }
    })

    let latest: VaultCtx | null = null
    render(
      <ToastProvider>
        <VaultProvider>
          <CaptureVault onValue={(v) => (latest = v)} />
        </VaultProvider>
      </ToastProvider>
    )

    await waitFor(() => {
      expect(latest?.isBooting).toBe(false)
    })

    await act(async () => {
      await latest!.unlockWithPassword('LocalPass!1234')
    })

    await act(async () => {
      await latest!.overwriteCloudVaultWithLocal(remoteVault.vault_id)
    })

    expect(deletedIds).toEqual(['remote-note-id', 'remote-vault-id'])
    const uploadedVault = Array.from(files.values()).find((f) => f.name === 'vault.json')
    expect(JSON.parse(uploadedVault!.content).vault_id).toBe(localVault.vault_id)
    const uploadedNote = Array.from(files.values()).find((f) => f.name === 'note_local-note.json')
    expect(uploadedNote).toBeTruthy()
    expect(latest!.vaultMismatch).toBeNull()
  })

  it('seals a vault from before there were seals, and warns of one with a wrong seal', async () => {
    const { vault, vaultKey } = await createVault('SealOldPass!12', FAST_KDF)
    const { seal: _, ...unsealed } = vault
    await noteRepository.saveVaultMeta(unsealed, { dirty: false })
    let latest: VaultCtx | null = null
    const { container } = render(
      <ToastProvider>
        <VaultProvider>
          <CaptureVault onValue={(v) => (latest = v)} />
        </VaultProvider>
      </ToastProvider>
    )
    await waitFor(() => expect(latest?.isBooting).toBe(false))
    await act(() => latest!.unlockWithPassword('SealOldPass!12'))
    const stored = (await noteRepository.getVaultMeta())!
    expect(await checkVaultSeal(stored.vault, vaultKey)).toBe('valid')
    expect(stored.dirty).toBe(true)
    expect(container.ownerDocument.body.textContent).not.toContain('書き換えられたおそれ')

    act(() => latest!.lockVault())
    const altered = { ...stored.vault, version: 7 }
    await noteRepository.saveVaultMeta(altered, { dirty: false })
    await act(() => latest!.unlockWithPassword('SealOldPass!12'))
    expect(container.ownerDocument.body.textContent).toContain('書き換えられたおそれ')
    expect((await noteRepository.getVaultMeta())!.vault).toEqual(altered)
  })

  it('starts up once, however often it is unlocked and locked', async () => {
    const { vault } = await createVault('StartOncePass!1', FAST_KDF)
    await noteRepository.saveVaultMeta(vault, { dirty: false })
    const starts = vi.spyOn(noteRepository, 'getAppMeta')
    const count = () => starts.mock.calls.filter(([key]) => key === 'last_sync_at').length

    let latest: VaultCtx | null = null
    render(
      <ToastProvider>
        <VaultProvider>
          <CaptureVault onValue={(v) => (latest = v)} />
        </VaultProvider>
      </ToastProvider>
    )
    await waitFor(() => expect(latest?.isBooting).toBe(false))
    for (let i = 0; i < 2; i++) {
      await act(() => latest!.unlockWithPassword('StartOncePass!1'))
      expect(latest!.isUnlocked).toBe(true)
      act(() => latest!.lockVault())
      expect(latest!.isUnlocked).toBe(false)
    }
    expect(count()).toBe(1)
    starts.mockRestore()
  })

  it('auto-syncs on visibilitychange with cooldown and pauses auto-sync after vault_mismatch', async () => {
    const { checkGoogleConnectionStatus } = await import('@/lib/sync')
    vi.mocked(checkGoogleConnectionStatus).mockResolvedValueOnce(true)
    const { vault: localVault } = await createVault('AutoSyncPass!12', FAST_KDF)
    const { vault: otherVault } = await createVault('OtherVaultPass!12', FAST_KDF)
    await noteRepository.saveVaultMeta(localVault, { dirty: false })

    mockDriveClient.listAppDataFiles.mockReset()
    mockDriveClient.downloadFile.mockReset()
    mockDriveClient.createFile.mockReset()
    mockDriveClient.listAppDataFiles.mockResolvedValue([
      {
        id: 'vault-file-1',
        name: 'vault.json',
        modifiedTime: '2026-12-22T00:00:00.000Z',
        md5Checksum: 'md5-v1'
      }
    ])
    mockDriveClient.downloadFile.mockResolvedValue(JSON.stringify(localVault))

    let nowMs = 1_000_000
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => nowMs)
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible'
    })

    let latest: VaultCtx | null = null
    render(
      <ToastProvider>
        <VaultProvider>
          <CaptureVault onValue={(v) => (latest = v)} />
        </VaultProvider>
      </ToastProvider>
    )

    try {
      await waitFor(() => {
        expect(latest?.isBooting).toBe(false)
        expect(latest?.googleConnected).toBe(true)
      })

      await act(async () => {
        await latest!.unlockWithPassword('AutoSyncPass!12')
      })
      await waitFor(() => {
        expect(mockDriveClient.listAppDataFiles).toHaveBeenCalledTimes(1)
        expect(latest?.lastSyncAt).toBeTruthy()
        expect(latest?.cloudSyncState).toBe('idle')
      })

      // Within 30s cooldown: visibilitychange must not trigger another sync
      nowMs += 10_000
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      expect(mockDriveClient.listAppDataFiles).toHaveBeenCalledTimes(1)

      // Past 30s cooldown: triggers sync and encounters vault_mismatch
      mockDriveClient.listAppDataFiles.mockResolvedValue([
        {
          id: 'vault-file-2',
          name: 'vault.json',
          modifiedTime: '2026-12-22T00:01:00.000Z',
          md5Checksum: 'md5-v2'
        }
      ])
      mockDriveClient.downloadFile.mockResolvedValue(JSON.stringify(otherVault))
      nowMs += 25_000
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'))
      })
      await waitFor(() => {
        expect(latest?.cloudSyncState).toBe('vault_mismatch')
      })
      expect(mockDriveClient.listAppDataFiles).toHaveBeenCalledTimes(2)

      // While paused by vault_mismatch: visibilitychange and online must NOT auto-sync
      nowMs += 60_000
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'))
        window.dispatchEvent(new Event('online'))
      })
      expect(mockDriveClient.listAppDataFiles).toHaveBeenCalledTimes(2)
    } finally {
      nowSpy.mockRestore()
    }
  })

  it('starts without a sync that stopped, when Google could not be connected first', async () => {
    window.history.replaceState({}, '', '/?auth_error=access_denied')
    let latest: VaultCtx | null = null
    render(
      <ToastProvider>
        <VaultProvider>
          <CaptureVault onValue={(v) => (latest = v)} />
        </VaultProvider>
      </ToastProvider>
    )
    await waitFor(() => expect(latest?.isBooting).toBe(false))
    expect(latest!.cloudSyncState).toBe('error')
    expect(latest!.syncError).toMatch(/許可されなかった/)

    const { vault, vaultKey } = await createVault('StartFresh!12', FAST_KDF)
    await act(async () => await latest!.commitNewVault(vault, vaultKey))
    expect(latest!.cloudSyncState).toBe('idle')
    expect(latest!.syncError).toBeNull()
  })

  it('auto-syncs immediately on boot when redirected back with ?auth=connected and local vault exists', async () => {
    const { checkGoogleConnectionStatus } = await import('@/lib/sync')
    vi.mocked(checkGoogleConnectionStatus).mockResolvedValueOnce(true)
    const { vault: localVault } = await createVault('OAuthBootPass!1', FAST_KDF)
    await noteRepository.saveVaultMeta(localVault, { dirty: false })

    mockDriveClient.listAppDataFiles.mockReset()
    mockDriveClient.downloadFile.mockReset()
    mockDriveClient.listAppDataFiles.mockResolvedValue([
      {
        id: 'vault-file-1',
        name: 'vault.json',
        modifiedTime: '2026-12-22T00:00:00.000Z',
        md5Checksum: 'md5-v1'
      }
    ])
    mockDriveClient.downloadFile.mockResolvedValue(JSON.stringify(localVault))

    window.history.replaceState({}, '', '/?auth=connected')
    let latest: VaultCtx | null = null
    render(
      <ToastProvider>
        <VaultProvider>
          <CaptureVault onValue={(v) => (latest = v)} />
        </VaultProvider>
      </ToastProvider>
    )

    await waitFor(() => {
      expect(latest?.isBooting).toBe(false)
      expect(latest?.googleConnected).toBe(true)
      expect(mockDriveClient.listAppDataFiles).toHaveBeenCalledTimes(1)
    })
  })
})
