import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ConfirmProvider } from '@/context/ConfirmContext'
import { ToastProvider } from '@/context/ToastContext'
import { VaultStaleError } from '@/context/vaultErrors'
import { CryptoError, type VaultDocument } from '@/lib/crypto'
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
  verifyCurrentPassword: vi.fn(),
  prepareNewPassword: vi.fn(),
  prepareNewVault: vi.fn(),
  rewrapPendingVaultPassword: vi.fn(),
  commitRekey: vi.fn(),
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
    mockVaultState.verifyCurrentPassword.mockReset()
    mockVaultState.prepareNewPassword.mockReset()
    mockVaultState.prepareNewVault.mockReset()
    mockVaultState.rewrapPendingVaultPassword.mockReset()
    mockVaultState.commitRekey.mockReset()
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
      screen.getByText(
        /以前のバックアップやGoogle Driveの履歴は、前の緊急用リカバリーキーで開けます/
      )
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
    fireEvent.click(screen.getByRole('button', { name: '新しい緊急用リカバリーキーを作る' }))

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
    fireEvent.click(screen.getByRole('button', { name: '新しい緊急用リカバリーキーを作る' }))
    const name = '緊急用リカバリーキー（ブロックごと）'
    await screen.findByRole('list', { name })

    fireEvent.click(screen.getByRole('button', { name: '言語' }))
    expect(screen.queryByRole('list', { name })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '緊急用リカバリーキー' }))
    expect(screen.getByRole('list', { name }).textContent).toContain('BBBB')
  })

  describe('in steps', () => {
    const NEW_PW = 'kumo-ringo-kagi-semi-tanuki-hasami'
    const OTHER_PW = 'hashi-tori-yuki-mori-kawa-sora'
    const nextVault = { ...mockVaultState.vaultDoc, version: 2 } as unknown as VaultDocument
    const sessionKey = {} as CryptoKey
    const extractableKey = {} as CryptoKey
    const onClose = vi.fn()

    const open = (start: string) => {
      onClose.mockReset()
      render(
        <ToastProvider>
          <ConfirmProvider>
            <SettingsDialog onClose={onClose} />
          </ConfirmProvider>
        </ToastProvider>
      )
      fireEvent.click(screen.getByRole('button', { name: 'マスターパスワード' }))
      fireEvent.click(screen.getByRole('button', { name: start }))
    }
    const type = (id: string, value: string) =>
      fireEvent.change(document.getElementById(id) as HTMLInputElement, { target: { value } })
    const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
    const heading = (name: string) => screen.findByRole('heading', { name })
    const choose = async (id: string, password = NEW_PW) => {
      type(id, password)
      fireEvent.click(
        await screen.findByRole('checkbox', { name: 'マスターパスワードを紙に書き写しました' })
      )
      const next = screen.getByRole('button', { name: '次へ' }) as HTMLButtonElement
      await waitFor(() => expect(next.disabled).toBe(false))
      fireEvent.click(next)
    }

    beforeEach(() => {
      mockVaultState.verifyCurrentPassword.mockResolvedValue({
        vault: mockVaultState.vaultDoc,
        extractableKey
      })
      mockVaultState.prepareNewPassword.mockResolvedValue({ nextVault, sessionKey })
      mockCryptoUnlockWithPassword.mockResolvedValue(sessionKey)
    })

    it('finds a wrong current password at once, then changes it only after the recall', async () => {
      open('変更を始める')
      await heading('01. 今のマスターパスワードを入力')
      expect(screen.queryByRole('button', { name: 'バックアップ' })).toBeNull()
      expect(document.getElementById('safety-new-pw')).toBeNull()

      mockVaultState.verifyCurrentPassword.mockRejectedValueOnce(
        new CryptoError('DECRYPTION_FAILED', 'no')
      )
      type('safety-cur-pw', 'wrong')
      press('次へ')
      expect((await screen.findByRole('alert')).textContent).toBe(
        '今のマスターパスワードが違います。'
      )

      type('safety-cur-pw', 'current-password')
      press('次へ')
      await heading('02. 新しいマスターパスワードを決める')
      await choose('safety-new-pw')
      await heading('03. マスターパスワードを思い出す')
      expect(mockVaultState.prepareNewPassword).toHaveBeenCalledWith(
        mockVaultState.vaultDoc,
        extractableKey,
        NEW_PW
      )
      expect(mockVaultState.commitPasswordChange).not.toHaveBeenCalled()

      press('戻る')
      await heading('02. 新しいマスターパスワードを決める')
      expect((document.getElementById('safety-new-pw') as HTMLInputElement).value).toBe(NEW_PW)
      press('次へ')
      await heading('03. マスターパスワードを思い出す')

      // Only someone who cannot recall it starts with an empty field
      mockCryptoUnlockWithPassword.mockRejectedValueOnce(new Error('no'))
      type('safety-verify-pw', 'forgotten')
      press('変更する')
      fireEvent.click(
        await screen.findByRole('button', { name: '新しいマスターパスワードを決め直す' })
      )
      await heading('02. 新しいマスターパスワードを決める')
      expect((document.getElementById('safety-new-pw') as HTMLInputElement).value).toBe('')
      await choose('safety-new-pw')
      await heading('03. マスターパスワードを思い出す')

      type('safety-verify-pw', NEW_PW)
      press('変更する')
      await waitFor(() =>
        expect(mockVaultState.commitPasswordChange).toHaveBeenCalledWith(nextVault, sessionKey)
      )
      expect(mockCryptoUnlockWithPassword).toHaveBeenCalledWith(nextVault, NEW_PW)
      expect(await screen.findByRole('button', { name: '変更を始める' })).toBeTruthy()
    })

    it('goes back one step at a time, and asks before leaving halfway', async () => {
      open('変更を始める')
      type('safety-cur-pw', 'current-password')
      press('次へ')
      await heading('02. 新しいマスターパスワードを決める')

      // A click beside the window does not throw away what was typed
      fireEvent.click(screen.getByRole('dialog', { name: '設定' }).parentElement as HTMLElement)
      expect(onClose).not.toHaveBeenCalled()

      fireEvent.keyDown(window, { key: 'Escape' })
      press('続ける')
      await heading('02. 新しいマスターパスワードを決める')

      press('戻る')
      await heading('01. 今のマスターパスワードを入力')
      expect((document.getElementById('safety-cur-pw') as HTMLInputElement).value).toBe('')
      press('設定に戻る')
      expect(screen.getByRole('button', { name: 'バックアップ' })).toBeTruthy()
      expect(onClose).not.toHaveBeenCalled()
    })

    it('starts over, saying why, if the data changed meanwhile', async () => {
      mockVaultState.commitPasswordChange.mockRejectedValueOnce(new VaultStaleError())
      open('変更を始める')
      type('safety-cur-pw', 'current-password')
      press('次へ')
      await heading('02. 新しいマスターパスワードを決める')
      await choose('safety-new-pw')
      await heading('03. マスターパスワードを思い出す')
      type('safety-verify-pw', NEW_PW)
      press('変更する')
      await heading('01. 今のマスターパスワードを入力')
      expect(screen.getByRole('alert').textContent).toMatch(/途中でデータが変わったため/)
    })

    it('keeps the new recovery key when the new password is chosen again', async () => {
      const recoveryKey = 'KG1-AAAA-BBBB'
      const vaultKey = {} as CryptoKey
      const rewrapped = { vault: { ...nextVault, version: 3 }, vaultKey }
      mockVaultState.prepareNewVault.mockResolvedValue({ vault: nextVault, vaultKey, recoveryKey })
      mockVaultState.rewrapPendingVaultPassword.mockResolvedValue(rewrapped)
      mockVaultState.commitRekey.mockResolvedValue(3)

      open('作り直しを始める')
      type('rekey-cur-pw', 'current-password')
      press('次へ')
      await heading('02. 新しいマスターパスワードを決める')
      await choose('rekey-new-pw')
      await heading('03. 新しい緊急用リカバリーキーを保管')
      fireEvent.click(
        screen.getByRole('checkbox', { name: '緊急用リカバリーキーを紙に書き写しました' })
      )
      // Going back loses nothing, and going on again without a change makes nothing anew
      press('戻る')
      await heading('02. 新しいマスターパスワードを決める')
      const field = () => document.getElementById('rekey-new-pw') as HTMLInputElement
      expect(field().value).toBe(NEW_PW)
      press('次へ')
      await heading('03. 新しい緊急用リカバリーキーを保管')
      expect(mockVaultState.rewrapPendingVaultPassword).not.toHaveBeenCalled()

      press('戻る')
      await heading('02. 新しいマスターパスワードを決める')
      // Another password has to be written down again
      await choose('rekey-new-pw', OTHER_PW)
      await heading('03. 新しい緊急用リカバリーキーを保管')
      expect(mockVaultState.prepareNewVault).toHaveBeenCalledTimes(1)
      expect(mockVaultState.rewrapPendingVaultPassword).toHaveBeenCalledWith(
        nextVault,
        recoveryKey,
        OTHER_PW
      )

      press('次へ')
      await heading('04. マスターパスワードを思い出す')
      type('rekey-verify-pw', NEW_PW)
      press('暗号鍵を作り直す')
      await waitFor(() =>
        expect(mockVaultState.commitRekey).toHaveBeenCalledWith({ ...rewrapped, recoveryKey })
      )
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
    expect(screen.getByRole('button', { name: 'ZIPを保存する' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'この端末のデータを初期化する' })).toBeNull()

    expect(screen.getByText(/Kageroに戻せる形で残すには/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '初期化' }))
    expect(screen.queryByRole('button', { name: 'ZIPを保存する' })).toBeNull()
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
