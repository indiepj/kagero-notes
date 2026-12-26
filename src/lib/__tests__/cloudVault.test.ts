import { describe, expect, it } from 'vitest'
import { dryRunVerifyBackup, parseAndVerifyBackupArchive } from '@/lib/backup'
import { type Argon2idParams, createVault, encryptNote } from '@/lib/crypto'
import type { GoogleDriveClient } from '@/lib/sync'
import { backupCloudVault, summarizeCloudVault } from '../cloudVault'

const FAST_KDF: Argon2idParams = { memoryKib: 1024, iterations: 1, parallelism: 1 }
const PASSWORD = 'CloudPass!1234'

interface MockFile {
  id: string
  name: string
  modifiedTime: string
  content: string
}

function mockDrive(files: MockFile[], failOn?: string) {
  const forbidden = () => {
    throw new Error('must stay read-only')
  }
  return {
    listAppDataFiles: async () => files.map(({ content: _content, ...meta }) => meta),
    downloadFile: async (id: string) => {
      if (id === failOn) throw new Error('network down')
      return files.find((f) => f.id === id)!.content
    },
    createFile: forbidden,
    updateFile: forbidden,
    deleteFile: forbidden
  } as unknown as GoogleDriveClient
}

async function cloudFixture() {
  const { vault, vaultKey } = await createVault(PASSWORD, FAST_KDF)
  const note = async (id: string, content: string) =>
    JSON.stringify(await encryptNote(vault.vault_id, vaultKey, id, { title: id, content }))
  const files: MockFile[] = [
    {
      id: 'f-vault',
      name: 'vault.json',
      modifiedTime: '2026-12-01T00:00:00.000Z',
      content: JSON.stringify(vault)
    },
    {
      id: 'f-a-old',
      name: 'note_a.json',
      modifiedTime: '2026-12-02T00:00:00.000Z',
      content: await note('a', 'old')
    },
    {
      id: 'f-a-new',
      name: 'note_a.json',
      modifiedTime: '2026-12-05T00:00:00.000Z',
      content: await note('a', 'new')
    },
    {
      id: 'f-b',
      name: 'note_b.json',
      modifiedTime: '2026-12-03T00:00:00.000Z',
      content: await note('b', 'text')
    },
    {
      id: 'f-other',
      name: 'unrelated.txt',
      modifiedTime: '2026-12-20T00:00:00.000Z',
      content: 'x'
    }
  ]
  return { vault, files }
}

describe('cloudVault', () => {
  it('summarizes note count and last change from the file list, ignoring duplicates and other files', async () => {
    const { files } = await cloudFixture()
    expect(await summarizeCloudVault(mockDrive(files))).toEqual({
      noteCount: 2,
      lastModifiedAt: '2026-12-05T00:00:00.000Z'
    })
  })

  it('writes a backup without any key that the original password can open', async () => {
    const { vault, files } = await cloudFixture()
    const { archive, skippedNotes } = await backupCloudVault(mockDrive(files), vault.vault_id)
    expect(skippedNotes).toBe(0)

    const reloaded = await parseAndVerifyBackupArchive(JSON.stringify(archive))
    const check = await dryRunVerifyBackup(reloaded, { type: 'password', value: PASSWORD })
    expect(check).toMatchObject({ ok: true, totalNotes: 2, decryptedCount: 2 })
  })

  it('reports broken note files instead of dropping them silently', async () => {
    const { vault, files } = await cloudFixture()
    files.find((f) => f.id === 'f-b')!.content = '{broken'
    const { archive, skippedNotes } = await backupCloudVault(mockDrive(files), vault.vault_id)
    expect(archive.notes.map((n) => n.id)).toEqual(['a'])
    expect(skippedNotes).toBe(1)
  })

  it('fails as a whole when a download fails or the cloud data has changed', async () => {
    const { vault, files } = await cloudFixture()
    await expect(backupCloudVault(mockDrive(files, 'f-b'), vault.vault_id)).rejects.toThrow(
      'network down'
    )
    await expect(backupCloudVault(mockDrive(files), 'another-vault')).rejects.toThrow(
      /データが変わったため/
    )
  })
})
