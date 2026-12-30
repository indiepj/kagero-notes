import 'fake-indexeddb/auto'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '@/context/ToastContext'
import { VaultStaleError } from '@/context/vaultErrors'
import { CryptoError, type VaultDocument } from '@/lib/crypto'
import { db, noteRepository } from '@/lib/db'
import { UnlockVaultScreen } from '../UnlockVaultScreen'

const {
  mockUnlockWithPassword,
  mockVerifyRecoveryKeyForReset,
  mockPrepareNewPassword,
  mockCommitRecoveryReset,
  mockResetLocalDeviceData,
  mockCryptoUnlockWithPassword
} = vi.hoisted(() => ({
  mockUnlockWithPassword: vi.fn(),
  mockVerifyRecoveryKeyForReset: vi.fn(),
  mockPrepareNewPassword: vi.fn(),
  mockCommitRecoveryReset: vi.fn(),
  mockResetLocalDeviceData: vi.fn(),
  mockCryptoUnlockWithPassword: vi.fn()
}))

vi.mock('@/context/VaultContext', () => ({
  useVault: () => ({
    unlockWithPassword: mockUnlockWithPassword,
    verifyRecoveryKeyForReset: mockVerifyRecoveryKeyForReset,
    prepareNewPassword: mockPrepareNewPassword,
    commitRecoveryReset: mockCommitRecoveryReset,
    resetLocalDeviceData: mockResetLocalDeviceData
  })
}))

vi.mock('@/lib/crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/crypto')>()
  return { ...actual, unlockVaultWithPassword: mockCryptoUnlockWithPassword }
})

describe('UnlockVaultScreen P2-4 & R-13', () => {
  beforeEach(async () => {
    mockUnlockWithPassword.mockReset()
    mockVerifyRecoveryKeyForReset.mockReset()
    mockPrepareNewPassword.mockReset()
    mockCommitRecoveryReset.mockReset()
    mockResetLocalDeviceData.mockReset()
    mockCryptoUnlockWithPassword.mockReset()
    await db.delete()
    await db.open()
  })

  afterEach(async () => {
    await db.close()
  })

  it('never stops the owner from trying again, however often the password is wrong', async () => {
    // Left behind by a version that held the input back for five minutes
    await noteRepository.setAppMeta(
      'unlock_lockout_state',
      JSON.stringify({ failedAttempts: 5, lockedUntil: Date.now() + 60_000 })
    )
    mockUnlockWithPassword.mockRejectedValue(new CryptoError('DECRYPTION_FAILED', 'Failed'))

    render(
      <ToastProvider>
        <UnlockVaultScreen />
      </ToastProvider>
    )

    const input = screen.getByLabelText('マスターパスワード') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'WrongPassword!12' } })
    for (let tries = 1; tries <= 7; tries++) {
      fireEvent.submit(input.closest('form')!)
      await waitFor(() => {
        expect(mockUnlockWithPassword).toHaveBeenCalledTimes(tries)
        expect(screen.getByRole('alert').textContent).toBe('マスターパスワードが違います。')
        expect(input.disabled).toBe(false)
      })
    }
  })

  it('R-13: shows the wrong-password message only on CryptoError DECRYPTION_FAILED', async () => {
    mockUnlockWithPassword.mockRejectedValueOnce(new Error('IndexedDB unavailable'))

    render(
      <ToastProvider>
        <UnlockVaultScreen />
      </ToastProvider>
    )

    const input = screen.getByLabelText('マスターパスワード')
    fireEvent.change(input, { target: { value: 'SomeValidPassword!12' } })
    fireEvent.submit(input.closest('form')!)

    await waitFor(() => {
      expect(screen.getByText(/IndexedDB unavailable/)).toBeTruthy()
    })
    expect(screen.queryByText(/マスターパスワードが違います/)).toBeNull()

    // Now simulate an actual wrong password (CryptoError DECRYPTION_FAILED)
    mockUnlockWithPassword.mockRejectedValueOnce(
      new CryptoError('DECRYPTION_FAILED', 'Failed to unwrap key')
    )
    fireEvent.change(input, { target: { value: 'WrongPassword!12' } })
    fireEvent.submit(input.closest('form')!)

    await waitFor(() => {
      expect(screen.getByText(/マスターパスワードが違います/)).toBeTruthy()
    })
    // Wrong password must keep the input intact so the user can fix a typo
    expect((input as HTMLInputElement).value).toBe('WrongPassword!12')

    // Successful unlock clears the password input
    mockUnlockWithPassword.mockResolvedValueOnce(undefined)
    fireEvent.submit(input.closest('form')!)
    await waitFor(() => {
      expect((input as HTMLInputElement).value).toBe('')
    })
  })
})

describe('UnlockVaultScreen 3-step recovery flow', () => {
  const NEW_PW = 'kumo-ringo-kagi-semi-tanuki-hasami'
  const fakeVault = { vault_id: 'vault-rec-1' } as unknown as VaultDocument
  const fakeNextVault = { vault_id: 'vault-rec-1', version: 2 } as unknown as VaultDocument
  const fakeExtractableKey = {} as CryptoKey
  const fakeSessionKey = {} as CryptoKey

  beforeEach(async () => {
    mockUnlockWithPassword.mockReset()
    mockVerifyRecoveryKeyForReset.mockReset()
    mockPrepareNewPassword.mockReset()
    mockCommitRecoveryReset.mockReset()
    mockResetLocalDeviceData.mockReset()
    mockCryptoUnlockWithPassword.mockReset()
    mockVerifyRecoveryKeyForReset.mockResolvedValue({
      vault: fakeVault,
      extractableKey: fakeExtractableKey
    })
    mockPrepareNewPassword.mockResolvedValue({
      nextVault: fakeNextVault,
      sessionKey: fakeSessionKey
    })
    mockCryptoUnlockWithPassword.mockImplementation(async (_vault: VaultDocument, pw: string) => {
      if (pw !== NEW_PW) throw new Error('DECRYPTION_FAILED')
      return fakeSessionKey
    })
    await db.delete()
    await db.open()
  })

  afterEach(async () => {
    await db.close()
  })

  it('runs Step 01 key check -> Step 02 password creator with guide generator -> Step 03 recall verify', async () => {
    render(
      <ToastProvider>
        <UnlockVaultScreen />
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'マスターパスワードを忘れたとき' }))

    // Step 01: recovery key verification
    expect(screen.getByRole('heading', { name: '01. 緊急用リカバリーキーを入力' })).toBeTruthy()
    fireEvent.change(document.getElementById('recover-rk') as HTMLTextAreaElement, {
      target: { value: 'KG1-TEST-KEY' }
    })
    fireEvent.click(screen.getByRole('button', { name: '次へ：新しいマスターパスワードを決める' }))
    await waitFor(() => expect(mockVerifyRecoveryKeyForReset).toHaveBeenCalledWith('KG1-TEST-KEY'))

    // Step 02: unified password creator (no confirm field, guide has generator button)
    expect(
      await screen.findByRole('heading', { name: '02. 新しいマスターパスワードを決める' })
    ).toBeTruthy()
    expect(document.getElementById('recover-confirm')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'おすすめの作り方' }))
    const guide = within(screen.getByRole('dialog', { name: 'マスターパスワードの作り方' }))
    expect(guide.getByRole('button', { name: 'ランダムな単語で作る' })).toBeTruthy()
    fireEvent.click(guide.getByRole('button', { name: '閉じる' }))

    fireEvent.change(document.getElementById('recover-pw') as HTMLInputElement, {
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
      expect(mockPrepareNewPassword).toHaveBeenCalledWith(fakeVault, fakeExtractableKey, NEW_PW)
    )

    // Step 03: recall check
    expect(
      await screen.findByRole('heading', { name: '03. マスターパスワードを思い出す' })
    ).toBeTruthy()
    expect(mockCommitRecoveryReset).not.toHaveBeenCalled()

    const verifyInput = document.getElementById('recover-verify') as HTMLInputElement
    fireEvent.change(verifyInput, { target: { value: 'wrong-passphrase' } })
    fireEvent.click(screen.getByRole('button', { name: '変更して開く' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(mockCommitRecoveryReset).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '新しいマスターパスワードを決め直す' })).toBeTruthy()

    fireEvent.change(verifyInput, { target: { value: NEW_PW } })
    fireEvent.click(screen.getByRole('button', { name: '変更して開く' }))
    await waitFor(() =>
      expect(mockCommitRecoveryReset).toHaveBeenCalledWith(fakeNextVault, fakeSessionKey)
    )
    expect(mockCryptoUnlockWithPassword).toHaveBeenLastCalledWith(fakeNextVault, NEW_PW)
  })

  it('goes back from Step 02 to Step 01, where the recovery key has to be typed again', async () => {
    render(
      <ToastProvider>
        <UnlockVaultScreen />
      </ToastProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'マスターパスワードを忘れたとき' }))
    fireEvent.change(document.getElementById('recover-rk') as HTMLTextAreaElement, {
      target: { value: 'KG1-TEST-KEY' }
    })
    fireEvent.click(screen.getByRole('button', { name: '次へ：新しいマスターパスワードを決める' }))
    await screen.findByRole('heading', { name: '02. 新しいマスターパスワードを決める' })

    fireEvent.click(screen.getByRole('button', { name: '戻る' }))
    expect(screen.getByRole('heading', { name: '01. 緊急用リカバリーキーを入力' })).toBeTruthy()
    expect((document.getElementById('recover-rk') as HTMLTextAreaElement).value).toBe('')

    fireEvent.click(screen.getByRole('button', { name: 'マスターパスワードの入力に戻る' }))
    expect(screen.getByRole('button', { name: 'マスターパスワードを忘れたとき' })).toBeTruthy()
  })

  it('expires recovery session after 5 minutes of inactivity and returns to lock screen', async () => {
    const baseTime = 1_700_000_000_000
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(baseTime)

    try {
      render(
        <ToastProvider>
          <UnlockVaultScreen />
        </ToastProvider>
      )

      fireEvent.click(screen.getByRole('button', { name: 'マスターパスワードを忘れたとき' }))
      fireEvent.change(document.getElementById('recover-rk') as HTMLTextAreaElement, {
        target: { value: 'KG1-TEST-KEY' }
      })
      fireEvent.click(
        screen.getByRole('button', { name: '次へ：新しいマスターパスワードを決める' })
      )
      expect(
        await screen.findByRole('heading', { name: '02. 新しいマスターパスワードを決める' })
      ).toBeTruthy()

      // The heading can show before the timer has started: let it start from the old time
      await act(async () => {})
      // Simulate returning to tab after 5 minutes in background
      nowSpy.mockReturnValue(baseTime + 5 * 60 * 1000)
      await act(async () => {
        Object.defineProperty(document, 'visibilityState', {
          value: 'visible',
          configurable: true
        })
        document.dispatchEvent(new Event('visibilitychange'))
      })

      expect(await screen.findByRole('button', { name: '開く' })).toBeTruthy()
      expect(
        screen.queryByRole('heading', { name: '02. 新しいマスターパスワードを決める' })
      ).toBeNull()
      expect(screen.getByText(/時間がたったので、最初に戻りました/)).toBeTruthy()
    } finally {
      nowSpy.mockRestore()
    }
  })

  it('exits recovery mode when commitRecoveryReset throws VaultStaleError', async () => {
    mockCommitRecoveryReset.mockRejectedValueOnce(new VaultStaleError())

    render(
      <ToastProvider>
        <UnlockVaultScreen />
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'マスターパスワードを忘れたとき' }))
    fireEvent.change(document.getElementById('recover-rk') as HTMLTextAreaElement, {
      target: { value: 'KG1-TEST-KEY' }
    })
    fireEvent.click(screen.getByRole('button', { name: '次へ：新しいマスターパスワードを決める' }))
    await screen.findByRole('heading', { name: '02. 新しいマスターパスワードを決める' })

    fireEvent.change(document.getElementById('recover-pw') as HTMLInputElement, {
      target: { value: NEW_PW }
    })
    const writtenCheckbox = await screen.findByRole('checkbox', {
      name: 'マスターパスワードを紙に書き写しました'
    })
    fireEvent.click(writtenCheckbox)
    const nextBtn = screen.getByRole('button', { name: '次へ' }) as HTMLButtonElement
    await waitFor(() => expect(nextBtn.disabled).toBe(false))
    fireEvent.click(nextBtn)

    const verifyInput = (await screen.findByLabelText('マスターパスワード')) as HTMLInputElement
    fireEvent.change(verifyInput, { target: { value: NEW_PW } })
    fireEvent.click(screen.getByRole('button', { name: '変更して開く' }))

    expect(await screen.findByRole('button', { name: '開く' })).toBeTruthy()
    expect(screen.getByText(/途中でデータが変わったため/)).toBeTruthy()
  })

  it('navigates from Recovery Step 01 to device reset and requires checkbox and confirmation phrase', async () => {
    mockResetLocalDeviceData.mockResolvedValueOnce(undefined)

    render(
      <ToastProvider>
        <UnlockVaultScreen />
      </ToastProvider>
    )

    // Primary lock screen must NOT show the reset link directly
    expect(screen.queryByRole('button', { name: /この端末のデータを初期化/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'マスターパスワードを忘れたとき' }))
    fireEvent.click(
      screen.getByRole('button', {
        name: '緊急用リカバリーキーもないとき（この端末のデータを初期化）'
      })
    )

    expect(
      await screen.findByRole('heading', { name: 'この端末のデータを初期化する' })
    ).toBeTruthy()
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

    const confirmInput = document.getElementById('unlock-reset-confirm') as HTMLInputElement
    fireEvent.change(confirmInput, { target: { value: 'リセット' } })
    expect(submitBtn.disabled).toBe(true)

    fireEvent.change(confirmInput, { target: { value: '初期化する' } })
    expect(submitBtn.disabled).toBe(false)

    fireEvent.click(submitBtn)
    await waitFor(() => expect(mockResetLocalDeviceData).toHaveBeenCalledTimes(1))
  })
})
