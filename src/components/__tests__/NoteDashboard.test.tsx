import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ConfirmProvider } from '@/context/ConfirmContext'
import { ToastProvider } from '@/context/ToastContext'
import { CloudUploadIncompleteError } from '@/context/vaultErrors'
import type { DecryptedNote } from '@/lib/decryptedNote'
import { NoteDashboard } from '../NoteDashboard'

const { mockDownload } = vi.hoisted(() => ({ mockDownload: vi.fn() }))
vi.mock('@/lib/backup', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/backup')>()),
  triggerFileDownload: mockDownload
}))

const mockMoveNote = vi.fn().mockResolvedValue(undefined)
const mockWide = vi.hoisted(() => ({ value: false }))
vi.mock('@/hooks/useWideLayout', () => ({ useWideLayout: () => mockWide.value }))
const mockSaveNote = vi.fn()
const mockRestoreNote = vi.fn().mockResolvedValue(undefined)
const mockPermanentlyDeleteNote = vi.fn().mockResolvedValue(undefined)
const mockLockVault = vi.fn()

const now = Date.now()
const recentIso = new Date(now - 2 * 60 * 60 * 1000).toISOString()
const oldIso = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString()

const baseNotes: DecryptedNote[] = [
  {
    id: 'note-1',
    title: '家族の口座情報',
    content: '# 見出し\n- [x] **暗証番号**を確認する `1234`',
    created_at: oldIso,
    updated_at: recentIso,
    deleted_at: null,
    pinned: true,
    sync_status: 'synced'
  },
  {
    id: 'note-2',
    title: '古いメモ',
    content: '昔の記録です。[リンク](https://example.com)',
    created_at: oldIso,
    updated_at: oldIso,
    deleted_at: null,
    pinned: false,
    sync_status: 'synced'
  }
]

const trashedNote: DecryptedNote = {
  id: 'note-trash',
  title: '削除済みメモ',
  content: 'ゴミ箱の中身',
  created_at: oldIso,
  updated_at: oldIso,
  deleted_at: recentIso,
  pinned: false,
  sync_status: 'synced'
}

const mockVaultState = {
  vaultDoc: {
    schema_version: 1,
    vault_id: 'test-vault-id',
    version: 1,
    created_at: oldIso,
    updated_at: recentIso,
    slots: {
      password: {
        kdf: 'argon2id',
        memory_kib: 65536,
        iterations: 3,
        parallelism: 1,
        salt: 's',
        iv: 'i',
        wrapped_key: 'w'
      },
      recovery: {
        kdf: 'hkdf-sha256',
        salt: 's',
        iv: 'i',
        wrapped_key: 'w',
        created_at: oldIso
      }
    }
  },
  notes: baseNotes,
  trashedNotes: [trashedNote],
  dirtyCount: 0,
  isOnline: true,
  googleConnected: true,
  googleAccountEmail: 'user@example.com' as string | null,
  cloudSyncState: 'idle' as 'idle' | 'syncing' | 'error' | 'reauth_required',
  lastSyncAt: recentIso,
  vaultMismatch: null as {
    status: 'vault_mismatch'
    localVaultId: string
    remoteVaultId: string
    remoteVault: unknown
    remoteVaultFileId: string
    remoteVaultMd5: string | null
  } | null,
  connectGoogleDrive: vi.fn(),
  syncNow: vi.fn(),
  adoptCloudVault: vi.fn(),
  inspectCloudVault: vi.fn(),
  exportCloudVaultBackup: vi.fn(),
  overwriteCloudVaultWithLocal: vi.fn(),
  lockVault: mockLockVault,
  moveNote: mockMoveNote,
  saveNote: mockSaveNote,
  softDeleteNote: vi.fn(),
  loadNoteRevisions: vi.fn().mockResolvedValue([]),
  restoreFromRevision: vi.fn(),
  restoreNote: mockRestoreNote,
  permanentlyDeleteNote: mockPermanentlyDeleteNote,
  verifyHandHeldRecoveryKey: vi.fn(),
  prepareRecoveryRotation: vi.fn(),
  commitRecoveryRotation: vi.fn(),
  exportEncryptedBackupArchive: vi.fn(),
  mergeBackupArchive: vi.fn(),
  exportPlaintextZipWithReauth: vi.fn(),
  listDriveVaultRevisions: vi.fn().mockResolvedValue([]),
  restoreDriveVaultRevision: vi.fn()
}

vi.mock('@/context/VaultContext', () => ({
  useVault: () => mockVaultState
}))

function renderDashboard() {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <NoteDashboard />
      </ConfirmProvider>
    </ToastProvider>
  )
}

const openTrash = () => fireEvent.click(screen.getByRole('button', { name: /^ゴミ箱/ }))

async function confirmDelete() {
  const sheet = await screen.findByRole('alertdialog', { name: '完全に消しますか' })
  fireEvent.click(within(sheet).getByRole('button', { name: '完全に消す' }))
}

describe('NoteDashboard', () => {
  beforeEach(() => {
    mockWide.value = false
    mockMoveNote.mockClear()
    mockSaveNote.mockReset()
    mockRestoreNote.mockClear()
    mockPermanentlyDeleteNote.mockClear()
    mockLockVault.mockClear()
    mockVaultState.notes = baseNotes
    mockVaultState.trashedNotes = [trashedNote]
    mockVaultState.googleConnected = true
    mockVaultState.googleAccountEmail = 'user@example.com'
    mockVaultState.vaultMismatch = null
    mockVaultState.overwriteCloudVaultWithLocal.mockReset()
    mockVaultState.adoptCloudVault.mockReset()
    mockVaultState.exportEncryptedBackupArchive.mockReset()
    mockVaultState.exportCloudVaultBackup.mockReset()
    mockVaultState.inspectCloudVault.mockReset()
    mockDownload.mockReset()
  })

  it('shows sync as an icon, with text only for a count and for sync that has stopped', () => {
    const sync = (state: Partial<typeof mockVaultState>) => {
      const before = { ...mockVaultState }
      Object.assign(mockVaultState, state)
      const { container, unmount } = renderDashboard()
      const button = container.querySelector('header button')!
      const shown = [
        button.querySelector('svg')?.classList.value.match(/lucide-(cloud\S*)/)?.[1],
        button.textContent,
        button.getAttribute('aria-label')?.split('、')[0]
      ]
      unmount()
      Object.assign(mockVaultState, before)
      return shown
    }

    expect(sync({})).toEqual(['cloud', '', '同期済み'])
    expect(sync({ googleConnected: false })).toEqual(['cloud-off', '', '同期なし'])
    expect(sync({ isOnline: false })).toEqual(['cloud-off', '', 'オフライン'])
    expect(sync({ cloudSyncState: 'syncing' })).toEqual(['cloud-upload', '', '同期中'])
    expect(sync({ dirtyCount: 3 })).toEqual(['cloud-upload', '3', '未同期 3件'])
    // Even with notes waiting, that it has stopped is what must be seen
    for (const cloudSyncState of ['error', 'reauth_required'] as const) {
      expect(sync({ cloudSyncState, dirtyCount: 3 })).toEqual([
        'cloud-alert',
        '同期停止中',
        '同期停止中'
      ])
    }
  })

  it('opens the Google Drive settings, and does not leave for Google, when not connected', () => {
    mockVaultState.googleConnected = false
    renderDashboard()
    fireEvent.click(screen.getByRole('button', { name: /^同期なし/ }))
    expect(mockVaultState.connectGoogleDrive).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Google Drive', current: 'page' })).toBeTruthy()
  })

  it('lists title and a summary for each note, and never a hidden value', () => {
    renderDashboard()

    const rows = screen.getAllByRole('listitem').map((el) => el.textContent)
    expect(rows).toEqual(['家族の口座情報すべて済み', '古いメモ昔の記録です。リンク'])
    expect(screen.queryByText(/1234/)).toBeNull()
  })

  it('permanently deletes from the trash only after confirming in the sheet', async () => {
    renderDashboard()
    openTrash()

    fireEvent.click(screen.getByRole('button', { name: '完全に消す' }))
    await screen.findByRole('alertdialog', { name: '完全に消しますか' })
    fireEvent.click(screen.getByRole('button', { name: '消さない' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(mockPermanentlyDeleteNote).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '完全に消す' }))
    await confirmDelete()
    await waitFor(() => expect(mockPermanentlyDeleteNote).toHaveBeenCalledTimes(1))
  })

  it('reports a failed permanent delete instead of claiming success', async () => {
    mockPermanentlyDeleteNote.mockRejectedValueOnce(new Error('端末の保存領域に書き込めません'))
    renderDashboard()
    openTrash()
    fireEvent.click(screen.getByRole('button', { name: '完全に消す' }))
    await confirmDelete()

    expect(await screen.findByText('完全に消せませんでした')).toBeTruthy()
    expect(screen.getByText('端末の保存領域に書き込めません')).toBeTruthy()
    expect(screen.queryByText('完全に消しました')).toBeNull()
  })

  it('says the old data is gone and the upload is unfinished when overwriting stops halfway', async () => {
    mockVaultState.vaultMismatch = {
      status: 'vault_mismatch',
      localVaultId: 'local-1234',
      remoteVaultId: 'remote-1234',
      remoteVault: { created_at: oldIso },
      remoteVaultFileId: 'drive-vault-1',
      remoteVaultMd5: 'md5-1'
    }
    mockVaultState.inspectCloudVault.mockResolvedValue({ noteCount: 1, lastModifiedAt: recentIso })
    // As in the real context, the mismatch is already cleared when the upload fails
    mockVaultState.overwriteCloudVaultWithLocal.mockImplementationOnce(async () => {
      mockVaultState.vaultMismatch = null
      throw new CloudUploadIncompleteError()
    })
    renderDashboard()
    fireEvent.click(screen.getByRole('button', { name: /Google Driveのデータを開けないとき/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /元に戻せないことを理解しました/ }))
    fireEvent.change(document.getElementById('overwrite-cloud-confirm') as HTMLInputElement, {
      target: { value: '上書きする' }
    })
    fireEvent.click(screen.getByRole('button', { name: '消して、この端末のデータで上書きする' }))

    expect(await screen.findByText('途中で止まりました')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByText('Google Driveのデータを上書きしました')).toBeNull()
    // The dashboard is usable again: its shortcuts are off only while a dialog is open
    fireEvent.keyDown(window, { key: 'l', ctrlKey: true })
    await waitFor(() => expect(mockLockVault).toHaveBeenCalledTimes(1))
  })

  it('leaves the trash out of sight while it is empty', () => {
    mockVaultState.trashedNotes = []
    for (const wide of [false, true]) {
      mockWide.value = wide
      const { unmount } = renderDashboard()
      expect(screen.queryByRole('button', { name: /^ゴミ箱 \d/ })).toBeNull()
      unmount()
    }
  })

  it('shows the trash with the days left, and comes back to the list', () => {
    renderDashboard()
    openTrash()
    expect(screen.getByText('削除済みメモ')).toBeTruthy()
    expect(screen.getByText('あと30日で消えます')).toBeTruthy()
    expect(screen.queryByText('家族の口座情報')).toBeNull()
    expect(screen.queryByRole('button', { name: '新しいメモ' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '元に戻す' }))
    expect(mockRestoreNote).toHaveBeenCalledWith('note-trash')

    fireEvent.click(screen.getByRole('button', { name: '閉じる' }))
    expect(screen.getByText('家族の口座情報')).toBeTruthy()
    expect(screen.getByRole('button', { name: '新しいメモ' })).toBeTruthy()
  })

  it('moves a note with the arrow keys while sorting, and opens nothing', () => {
    renderDashboard()
    fireEvent.click(screen.getByRole('button', { name: '並べ替える' }))

    const grip = screen.getByRole('button', { name: /^古いメモを動かす/ })
    fireEvent.keyDown(grip, { key: 'ArrowDown' })
    expect(mockMoveNote).not.toHaveBeenCalled()
    fireEvent.keyDown(grip, { key: 'ArrowUp' })
    expect(mockMoveNote).toHaveBeenCalledWith('note-2', 0)

    fireEvent.click(screen.getByText('古いメモ'))
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '終わる' }))
    expect(screen.queryByRole('button', { name: /を動かす/ })).toBeNull()
  })

  it('moves a note once, on release, when it is dragged by its grip', () => {
    renderDashboard()
    fireEvent.click(screen.getByRole('button', { name: '並べ替える' }))
    screen.getAllByRole('listitem').forEach((row, i) => {
      row.getBoundingClientRect = () => new DOMRect(0, i * 64, 390, 64)
    })

    const grip = screen.getByRole('button', { name: /^家族の口座情報を動かす/ })
    fireEvent.pointerDown(grip, { button: 0, pointerId: 1, clientY: 30 })
    fireEvent.pointerMove(window, { pointerId: 1, clientY: 110 })
    expect(mockMoveNote).not.toHaveBeenCalled()
    fireEvent.pointerUp(window, { pointerId: 1, clientY: 110 })
    expect(mockMoveNote.mock.calls).toEqual([['note-1', 1]])

    // Taken away by the system (a call, a notification): nothing moves
    fireEvent.pointerDown(grip, { button: 0, pointerId: 2, clientY: 30 })
    fireEvent.pointerMove(window, { pointerId: 2, clientY: 110 })
    fireEvent.pointerCancel(window, { pointerId: 2 })
    expect(mockMoveNote).toHaveBeenCalledTimes(1)
  })

  it('stores what is typed before showing another note on a wide window', async () => {
    mockWide.value = true
    mockSaveNote.mockImplementation(async (input) => ({ ...baseNotes[0], ...input }))
    renderDashboard()

    // The top note is open from the start
    const pane = screen.getByRole('region', { name: 'メモ' })
    fireEvent.click(within(pane).getByRole('button', { name: '書き直す' }))
    fireEvent.change(within(pane).getByLabelText('本文'), { target: { value: '書きかけ' } })
    fireEvent.click(screen.getByRole('button', { name: /^古いメモ/ }))

    await waitFor(() =>
      expect(
        within(screen.getByRole('region', { name: 'メモ' })).getByRole('heading', {
          name: '古いメモ'
        })
      ).toBeTruthy()
    )
    expect(mockSaveNote).toHaveBeenCalledTimes(1)
    expect(mockSaveNote.mock.calls[0]![0]).toMatchObject({ id: 'note-1', content: '書きかけ' })
  })

  it('stays on the note, and says so, when it cannot be stored', async () => {
    mockWide.value = true
    mockSaveNote.mockRejectedValue(new Error('端末の保存領域に書き込めません'))
    renderDashboard()

    const pane = screen.getByRole('region', { name: 'メモ' })
    fireEvent.click(within(pane).getByRole('button', { name: '書き直す' }))
    fireEvent.change(within(pane).getByLabelText('本文'), { target: { value: '書きかけ' } })
    fireEvent.click(screen.getByRole('button', { name: /^古いメモ/ }))

    expect(await screen.findByText('端末の保存領域に書き込めません')).toBeTruthy()
    expect((within(pane).getByLabelText('本文') as HTMLTextAreaElement).value).toBe('書きかけ')

    // Locking would lose the text, so it asks first
    fireEvent.click(screen.getByRole('button', { name: 'ロック' }))
    const sheet = await screen.findByRole('alertdialog')
    expect(mockLockVault).not.toHaveBeenCalled()
    fireEvent.click(within(sheet).getByRole('button', { name: '消してロックする' }))
    await waitFor(() => expect(mockLockVault).toHaveBeenCalledTimes(1))
  })

  it('filters notes with search input and resets when clear button is clicked', () => {
    renderDashboard()

    const searchInput = screen.getByPlaceholderText('2件から探す')
    fireEvent.change(searchInput, { target: { value: '昔の記録' } })

    expect(screen.queryByText('家族の口座情報')).toBeNull()
    expect(screen.getByText('古いメモ')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '探すのをやめる' }))
    expect((searchInput as HTMLInputElement).value).toBe('')
    expect(screen.getByText('家族の口座情報')).toBeTruthy()
  })

  it('says how many changes exist only here when sync fails', () => {
    const state = mockVaultState as { cloudSyncState: string; dirtyCount: number }
    state.cloudSyncState = 'error'
    state.dirtyCount = 2
    try {
      renderDashboard()
      expect(screen.getByRole('alert').textContent).toContain(
        '2件の変更が、まだこの端末にしかありません。'
      )
      expect(screen.getByRole('button', { name: 'もう一度同期する' })).toBeTruthy()
    } finally {
      state.cloudSyncState = 'idle'
      state.dirtyCount = 0
    }
  })

  it('opens the settings, and forgets a typed recovery key when they close', () => {
    renderDashboard()

    fireEvent.click(screen.getByRole('button', { name: '設定' }))
    expect(
      screen.getByText(
        /以前のバックアップやGoogle Driveの履歴は、前の緊急用リカバリーキーで開けます/
      )
    ).toBeTruthy()

    const rkInput = screen.getByLabelText('確認する緊急用リカバリーキー') as HTMLTextAreaElement
    fireEvent.change(rkInput, { target: { value: 'KG1-SENSITIVE-DRAFT' } })
    expect(rkInput.value).toBe('KG1-SENSITIVE-DRAFT')

    fireEvent.click(screen.getByRole('button', { name: '閉じる' }))
    fireEvent.click(screen.getByRole('button', { name: '設定' }))
    const reopenedInput = screen.getByLabelText(
      '確認する緊急用リカバリーキー'
    ) as HTMLTextAreaElement
    expect(reopenedInput.value).toBe('')
  })

  it('spells out what switching to the Drive data erases and offers a backup first', async () => {
    mockVaultState.vaultMismatch = {
      status: 'vault_mismatch',
      localVaultId: 'local-1234',
      remoteVaultId: '9be221a4-3f7c-4b92-8e1a-2c5f9b0d4e11',
      remoteVault: { created_at: oldIso },
      remoteVaultFileId: 'drive-vault-1',
      remoteVaultMd5: 'md5-1'
    }
    mockVaultState.exportEncryptedBackupArchive.mockResolvedValueOnce({ notes: [] })
    renderDashboard()

    fireEvent.click(screen.getByRole('button', { name: 'Google Driveのデータに切り替える' }))
    const sheet = await screen.findByRole('alertdialog')
    expect(sheet.textContent).toContain('メモ3件（ゴミ箱を含む）と書き直す前の内容をすべて消して')

    fireEvent.click(screen.getByRole('button', { name: 'バックアップを保存する' }))
    expect(await screen.findByRole('button', { name: 'バックアップを保存しました' })).toBeTruthy()
    expect(mockVaultState.exportEncryptedBackupArchive).toHaveBeenCalledWith(true)
    expect(mockDownload.mock.calls[0][1]).toMatch(/^kagero-backup-.*\.kagero\.json$/)
    // Saving the backup is not consent to switch
    expect(mockVaultState.adoptCloudVault).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '消して切り替える' }))
    await waitFor(() => expect(mockVaultState.adoptCloudVault).toHaveBeenCalledTimes(1))
  })

  it('shows what overwriting deletes from Drive, can back it up, and requires checkbox + phrase', async () => {
    const remoteVaultId = '9be221a4-3f7c-4b92-8e1a-2c5f9b0d4e11'
    mockVaultState.vaultMismatch = {
      status: 'vault_mismatch',
      localVaultId: 'local-1234',
      remoteVaultId,
      remoteVault: { created_at: oldIso },
      remoteVaultFileId: 'drive-vault-1',
      remoteVaultMd5: 'md5-1'
    }
    mockVaultState.overwriteCloudVaultWithLocal.mockResolvedValueOnce(undefined)
    mockVaultState.inspectCloudVault.mockResolvedValue({ noteCount: 42, lastModifiedAt: recentIso })
    mockVaultState.exportCloudVaultBackup.mockResolvedValue({
      archive: { notes: [{}, {}] },
      skippedNotes: 1
    })

    renderDashboard()

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Google Driveのデータを開けないとき（消して、この端末のデータで上書きする）'
      })
    )

    expect(
      screen.getByRole('dialog', { name: 'Google Driveのデータを消して上書きする' })
    ).toBeTruthy()
    const submitBtn = screen.getByRole('button', {
      name: '消して、この端末のデータで上書きする'
    }) as HTMLButtonElement
    expect(submitBtn.disabled).toBe(true)

    expect(await screen.findByText('42件（ゴミ箱を含む）')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'バックアップを保存する' }))
    expect(await screen.findByRole('button', { name: '2件のメモを保存しました' })).toBeTruthy()
    expect(screen.getByText(/1\s*件はバックアップに入れられませんでした/)).toBeTruthy()
    expect(mockVaultState.exportCloudVaultBackup).toHaveBeenCalledWith(remoteVaultId)
    expect(mockDownload).toHaveBeenCalledTimes(1)

    fireEvent.click(
      screen.getByRole('checkbox', {
        name: 'Google Driveの古いデータとGoogle Driveの履歴が消え、元に戻せないことを理解しました'
      })
    )
    expect(submitBtn.disabled).toBe(true)

    const confirmInput = document.getElementById('overwrite-cloud-confirm') as HTMLInputElement
    fireEvent.change(confirmInput, { target: { value: '9be221a4' } })
    expect(submitBtn.disabled).toBe(true)

    fireEvent.change(confirmInput, { target: { value: '上書きする' } })
    expect(submitBtn.disabled).toBe(false)

    fireEvent.click(submitBtn)
    await waitFor(() =>
      expect(mockVaultState.overwriteCloudVaultWithLocal).toHaveBeenCalledWith(remoteVaultId)
    )
  })
})
