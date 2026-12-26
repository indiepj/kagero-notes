import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ConfirmProvider } from '@/context/ConfirmContext'
import { ToastProvider } from '@/context/ToastContext'
import { VaultStaleError } from '@/context/vaultErrors'
import type { VaultDocument } from '@/lib/crypto'
import { SettingsDialog } from '../settings/SettingsDialog'

const { mockCryptoUnlockWithPassword } = vi.hoisted(() => ({
  mockCryptoUnlockWithPassword: vi.fn()
}))

vi.mock('@/lib/crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/crypto')>()
  return { ...actual, unlockVaultWithPassword: mockCryptoUnlockWithPassword }
})

const mockVaultState = {
  vaultDoc: {
    schema_version: 1,
    vault_id: 'test-vault-id',
    version: 1,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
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
        created_at: '2026-01-01T00:00:00.000Z'
      }
    }
  },
  notes: [],
  trashedNotes: [],
  googleConnected: false,
  googleAccountEmail: null as string | null,
  verifyHandHeldRecoveryKey: vi.fn(),
  preparePasswordChange: vi.fn(),
  commitPasswordChange: vi.fn(),
  prepareRecoveryRotation: vi.fn(),
  commitRecoveryRotation: vi.fn(),
  exportEncryptedBackupArchive: vi.fn(),
  mergeBackupArchive: vi.fn(),
  exportPlaintextZipWithReauth: vi.fn(),
  resetLocalDeviceData: vi.fn(),
  listDriveVaultRevisions: vi.fn().mockResolvedValue([]),
  restoreDriveVaultRevision: vi.fn()
}

vi.mock('@/context/VaultContext', () => ({
  useVault: () => mockVaultState
}))

describe('SettingsDialog', () => {
  beforeEach(() => {
    mockVaultState.googleConnected = false
    mockVaultState.googleAccountEmail = null
    mockVaultState.prepareRecoveryRotation.mockReset()
    mockVaultState.commitRecoveryRotation.mockReset()
    mockVaultState.preparePasswordChange.mockReset()
    mockVaultState.commitPasswordChange.mockReset()
    mockVaultState.resetLocalDeviceData.mockReset()
    mockCryptoUnlockWithPassword.mockReset()
  })

  it('closes on Escape', () => {
    const onClose = vi.fn()
    render(
      <ToastProvider>
        <ConfirmProvider>
          <SettingsDialog onClose={onClose} />
        </ConfirmProvider>
      </ToastProvider>
    )

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('P1-4: explains that old backups and Drive revisions remain valid with the old recovery key', () => {
    render(
      <ToastProvider>
        <ConfirmProvider>
          <SettingsDialog onClose={vi.fn()} />
        </ConfirmProvider>
      </ToastProvider>
    )

    expect(
      screen.getByText(/以前のバックアップやGoogle Driveの履歴は古いキーで開けます/)
    ).toBeTruthy()
  })

  it('displays the connected Google Drive account email in the Google Drive tab', () => {
    mockVaultState.googleConnected = true
    mockVaultState.googleAccountEmail = 'test-account@example.com'

    render(
      <ToastProvider>
        <ConfirmProvider>
          <SettingsDialog onClose={vi.fn()} />
        </ConfirmProvider>
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Google Drive' }))
    expect(screen.getByText('test-account@example.com')).toBeTruthy()
  })

  it('uses numbered blocks and paper checkbox (no copy button or textarea) for recovery key rotation', async () => {
    const { generateRecoveryKey } =
      await vi.importActual<typeof import('@/lib/crypto')>('@/lib/crypto')
    const rk = (await generateRecoveryKey()).formatted
    const nextVault = { ...mockVaultState.vaultDoc, version: 2 } as unknown as VaultDocument
    mockVaultState.prepareRecoveryRotation.mockResolvedValue({ nextVault, recoveryKey: rk })

    render(
      <ToastProvider>
        <ConfirmProvider>
          <SettingsDialog onClose={vi.fn()} />
        </ConfirmProvider>
      </ToastProvider>
    )

    fireEvent.change(screen.getByLabelText('今のマスターパスワード'), {
      target: { value: 'current-password' }
    })
    fireEvent.click(screen.getByRole('button', { name: '新しいキーを作る' }))

    const blocks = await screen.findByRole('list', { name: '緊急用リカバリーキー（ブロックごと）' })
    expect(blocks.querySelectorAll('li')).toHaveLength(rk.split('-').length)
    expect(screen.queryByRole('button', { name: /コピー/ })).toBeNull()
    expect(screen.queryByLabelText('控えた新しい緊急用リカバリーキー')).toBeNull()

    const commitBtn = screen.getByRole('button', {
      name: '切り替える'
    }) as HTMLButtonElement
    expect(commitBtn.disabled).toBe(true)
    fireEvent.click(
      screen.getByRole('checkbox', { name: '緊急用リカバリーキーを紙に書き写しました' })
    )
    expect(commitBtn.disabled).toBe(false)
    fireEvent.click(commitBtn)

    await waitFor(() =>
      expect(mockVaultState.commitRecoveryRotation).toHaveBeenCalledWith(nextVault)
    )
  })

  it('keeps a new recovery key that is being written down while another section is open', async () => {
    const nextVault = { ...mockVaultState.vaultDoc, version: 2 } as unknown as VaultDocument
    const recoveryKey = 'KG1-AAAA-BBBB'
    mockVaultState.prepareRecoveryRotation.mockResolvedValue({ nextVault, recoveryKey })
    render(
      <ToastProvider>
        <ConfirmProvider>
          <SettingsDialog onClose={vi.fn()} />
        </ConfirmProvider>
      </ToastProvider>
    )
    fireEvent.change(screen.getByLabelText('今のマスターパスワード'), { target: { value: 'pw' } })
    fireEvent.click(screen.getByRole('button', { name: '新しいキーを作る' }))
    const name = '緊急用リカバリーキー（ブロックごと）'
    await screen.findByRole('list', { name })

    fireEvent.click(screen.getByRole('button', { name: '言語' }))
    expect(screen.queryByRole('list', { name })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '緊急用リカバリーキー' }))
    expect(screen.getByRole('list', { name }).textContent).toContain('BBBB')
  })

  it('uses unified password creator (no confirm field) and recall check for password change tab', async () => {
    const NEW_PW = 'kumo-ringo-kagi-semi-tanuki-hasami'
    const nextVault = { ...mockVaultState.vaultDoc, version: 2 } as unknown as VaultDocument
    const sessionKey = {} as CryptoKey
    mockVaultState.preparePasswordChange.mockResolvedValue({ nextVault, sessionKey })
    mockCryptoUnlockWithPassword.mockResolvedValue(sessionKey)

    render(
      <ToastProvider>
        <ConfirmProvider>
          <SettingsDialog onClose={vi.fn()} />
        </ConfirmProvider>
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'マスターパスワード' }))
    expect(document.getElementById('safety-confirm-pw')).toBeNull()

    fireEvent.change(document.getElementById('safety-cur-pw') as HTMLInputElement, {
      target: { value: 'current-password' }
    })
    fireEvent.change(document.getElementById('safety-new-pw') as HTMLInputElement, {
      target: { value: NEW_PW }
    })
    const nextBtn = screen.getByRole('button', { name: '次へ' }) as HTMLButtonElement
    const writtenCheckbox = await screen.findByRole('checkbox', {
      name: 'マスターパスワードを紙に書き写しました'
    })
    expect(nextBtn.disabled).toBe(true)
    fireEvent.click(writtenCheckbox)
    await waitFor(() => expect(nextBtn.disabled).toBe(false))
    fireEvent.click(nextBtn)

    await waitFor(() =>
      expect(mockVaultState.preparePasswordChange).toHaveBeenCalledWith('current-password', NEW_PW)
    )

    const verifyInput = (await screen.findByLabelText('マスターパスワード')) as HTMLInputElement
    fireEvent.change(verifyInput, { target: { value: NEW_PW } })
    fireEvent.click(screen.getByRole('button', { name: '変更する' }))

    await waitFor(() =>
      expect(mockVaultState.commitPasswordChange).toHaveBeenCalledWith(nextVault, sessionKey)
    )
    expect(mockCryptoUnlockWithPassword).toHaveBeenCalledWith(nextVault, NEW_PW)
  })

  it('clears pending password change when modal closes and resets pending on VaultStaleError', async () => {
    const NEW_PW = 'kumo-ringo-kagi-semi-tanuki-hasami'
    const nextVault = { ...mockVaultState.vaultDoc, version: 2 } as unknown as VaultDocument
    const sessionKey = {} as CryptoKey
    mockVaultState.preparePasswordChange.mockResolvedValue({ nextVault, sessionKey })
    mockCryptoUnlockWithPassword.mockResolvedValue(sessionKey)
    mockVaultState.commitPasswordChange.mockRejectedValueOnce(new VaultStaleError())

    const { rerender } = render(
      <ToastProvider>
        <ConfirmProvider>
          <SettingsDialog onClose={vi.fn()} />
        </ConfirmProvider>
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'マスターパスワード' }))
    fireEvent.change(document.getElementById('safety-cur-pw') as HTMLInputElement, {
      target: { value: 'current-password' }
    })
    fireEvent.change(document.getElementById('safety-new-pw') as HTMLInputElement, {
      target: { value: NEW_PW }
    })
    const writtenCheckbox = await screen.findByRole('checkbox', {
      name: 'マスターパスワードを紙に書き写しました'
    })
    fireEvent.click(writtenCheckbox)
    const nextBtn = screen.getByRole('button', { name: '次へ' }) as HTMLButtonElement
    await waitFor(() => expect(nextBtn.disabled).toBe(false))
    fireEvent.click(nextBtn)
    await screen.findByRole('button', { name: '変更する' })

    // Closing and reopening clears pending state
    rerender(
      <ToastProvider>
        <ConfirmProvider>{null}</ConfirmProvider>
      </ToastProvider>
    )
    rerender(
      <ToastProvider>
        <ConfirmProvider>
          <SettingsDialog onClose={vi.fn()} />
        </ConfirmProvider>
      </ToastProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'マスターパスワード' }))
    expect(screen.queryByRole('button', { name: '変更する' })).toBeNull()

    // Re-enter and trigger VaultStaleError on commit
    fireEvent.change(document.getElementById('safety-cur-pw') as HTMLInputElement, {
      target: { value: 'current-password' }
    })
    fireEvent.change(document.getElementById('safety-new-pw') as HTMLInputElement, {
      target: { value: NEW_PW }
    })
    const writtenCheckbox2 = await screen.findByRole('checkbox', {
      name: 'マスターパスワードを紙に書き写しました'
    })
    fireEvent.click(writtenCheckbox2)
    const nextBtn2 = screen.getByRole('button', { name: '次へ' }) as HTMLButtonElement
    await waitFor(() => expect(nextBtn2.disabled).toBe(false))
    fireEvent.click(nextBtn2)

    const verifyInput = (await screen.findByLabelText('マスターパスワード')) as HTMLInputElement
    fireEvent.change(verifyInput, { target: { value: NEW_PW } })
    fireEvent.click(screen.getByRole('button', { name: '変更する' }))

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: '変更する' })).toBeNull()
      expect(screen.getAllByText(/途中でデータが変わったため/).length).toBeGreaterThan(0)
    })
  })

  it('resets local device data from the 初期化 tab only after checkbox and confirmation phrase', async () => {
    const onClose = vi.fn()
    mockVaultState.resetLocalDeviceData.mockResolvedValueOnce(undefined)

    render(
      <ToastProvider>
        <ConfirmProvider>
          <SettingsDialog onClose={onClose} />
        </ConfirmProvider>
      </ToastProvider>
    )

    // Exporting and erasing sit apart: neither is on the other's page
    fireEvent.click(screen.getByRole('button', { name: 'エクスポート' }))
    expect(screen.getByRole('button', { name: 'ZIPをダウンロード' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'この端末のデータを初期化する' })).toBeNull()

    expect(screen.getByText(/Kageroに戻せる形で残すには/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '初期化' }))
    expect(screen.queryByRole('button', { name: 'ZIPをダウンロード' })).toBeNull()
    const submitBtn = screen.getByRole('button', {
      name: 'この端末のデータを初期化する'
    }) as HTMLButtonElement
    expect(submitBtn.disabled).toBe(true)

    fireEvent.click(
      screen.getByRole('checkbox', {
        name: 'この端末のデータがすべて消え、元に戻せないことを理解しました'
      })
    )
    expect(submitBtn.disabled).toBe(true)

    fireEvent.change(document.getElementById('safety-reset-confirm') as HTMLInputElement, {
      target: { value: '初期化する' }
    })
    expect(submitBtn.disabled).toBe(false)

    fireEvent.click(submitBtn)
    await waitFor(() => expect(mockVaultState.resetLocalDeviceData).toHaveBeenCalledTimes(1))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
