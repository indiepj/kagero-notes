import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '@/context/ToastContext'
import type { VaultDocument } from '@/lib/crypto'
import { SetupVaultFlow } from '../SetupVaultFlow'

const PASSWORD = 'kumo-ringo-kagi-semi-tanuki-hasami'
const NEW_PASSWORD = 'neko-kuma-yama-kawa-sora-mori'

const mocks = vi.hoisted(() => ({
  prepareNewVault: vi.fn(),
  rewrapPendingVaultPassword: vi.fn(),
  commitNewVault: vi.fn(),
  unlockVaultWithPassword: vi.fn()
}))

vi.mock('@/context/VaultContext', () => ({
  useVault: () => ({
    prepareNewVault: mocks.prepareNewVault,
    rewrapPendingVaultPassword: mocks.rewrapPendingVaultPassword,
    commitNewVault: mocks.commitNewVault,
    importReplaceBackup: vi.fn(),
    connectGoogleDrive: vi.fn()
  })
}))

vi.mock('@/lib/crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/crypto')>()
  return { ...actual, unlockVaultWithPassword: mocks.unlockVaultWithPassword }
})

const fakeVault = { vault_id: 'vault-test-0001' } as unknown as VaultDocument
const fakeKey = {} as CryptoKey

async function goToRecoveryStep() {
  const { generateRecoveryKey } =
    await vi.importActual<typeof import('@/lib/crypto')>('@/lib/crypto')
  const rk = (await generateRecoveryKey()).formatted
  mocks.prepareNewVault.mockResolvedValue({ vault: fakeVault, vaultKey: fakeKey, recoveryKey: rk })

  render(
    <ToastProvider>
      <SetupVaultFlow />
    </ToastProvider>
  )

  fireEvent.click(screen.getByRole('button', { name: '新しく始める' }))

  // Step 01: 確認欄はない
  expect(document.getElementById('setup-confirm')).toBeNull()
  fireEvent.change(document.getElementById('setup-pw') as HTMLInputElement, {
    target: { value: PASSWORD }
  })
  const next = screen.getByRole('button', { name: /次へ：緊急用リカバリーキーを保管/ })
  const pwCheckbox = await screen.findByRole('checkbox', {
    name: 'マスターパスワードを紙に書き写しました'
  })
  expect((next as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(pwCheckbox)
  await waitFor(() => expect((next as HTMLButtonElement).disabled).toBe(false))
  fireEvent.click(next)
  await waitFor(() => expect(mocks.prepareNewVault).toHaveBeenCalledWith(PASSWORD))

  // Step 02: キーは番号付きのブロックで表示し、コピーボタンも確認欄もない
  const blocks = await screen.findByRole('list', { name: '緊急用リカバリーキー（ブロックごと）' })
  expect(screen.getByRole('note').textContent).toContain('緊急用リカバリーキーだけでメモを開ける')
  return { rk, blockTexts: Array.from(blocks.querySelectorAll('li')).map((li) => li.textContent) }
}

async function goToVerifyStep() {
  const { rk } = await goToRecoveryStep()
  const blocks = screen.getByRole('list', { name: '緊急用リカバリーキー（ブロックごと）' })
  const groups = rk.split('-')
  const items = blocks.querySelectorAll('li')
  expect(items).toHaveLength(groups.length)
  expect(items[0].textContent).toBe('01KG1')
  groups.forEach((g, i) => {
    expect(items[i].textContent).toBe(`${String(i + 1).padStart(2, '0')}${g}`)
    const spans = items[i].querySelectorAll('span')
    expect(spans[0].className).toContain('select-none')
    expect(spans[1].className).not.toContain('select-none')
  })
  expect(screen.queryByRole('button', { name: /コピー/ })).toBeNull()
  expect(screen.queryByRole('button', { name: /リカバリーキット/ })).toBeNull()
  expect(screen.queryByText(/Step 02 \/ 03/)).toBeNull()
  expect(document.getElementById('confirm-rk')).toBeNull()
  const next2 = screen.getByRole('button', {
    name: '次へ：マスターパスワードを思い出す'
  }) as HTMLButtonElement
  expect(next2.disabled).toBe(true)
  fireEvent.click(
    screen.getByRole('checkbox', { name: '緊急用リカバリーキーを紙に書き写しました' })
  )
  expect(next2.disabled).toBe(false)
  fireEvent.click(next2)

  // Step 03
  expect(
    await screen.findByRole('heading', { name: '03. マスターパスワードを思い出す' })
  ).toBeTruthy()
  // Step 01 の入力値は画面に残っていない
  expect(screen.queryByDisplayValue(PASSWORD)).toBeNull()
  // リカバリーキーも画面から消えている
  expect(screen.queryByRole('list', { name: '緊急用リカバリーキー（ブロックごと）' })).toBeNull()
  expect(screen.queryByText(rk.split('-')[1])).toBeNull()
  expect(mocks.commitNewVault).not.toHaveBeenCalled()
  return { rk }
}

describe('Setup Step 03: master password recall', () => {
  beforeEach(() => {
    mocks.prepareNewVault.mockReset()
    mocks.rewrapPendingVaultPassword.mockReset()
    mocks.commitNewVault.mockReset()
    mocks.unlockVaultWithPassword.mockReset()
    mocks.unlockVaultWithPassword.mockImplementation(async (_vault: VaultDocument, pw: string) => {
      if (pw !== PASSWORD) throw new Error('DECRYPTION_FAILED')
      return fakeKey
    })
  })

  it('commits the vault only after the password opens the new vault', async () => {
    await goToVerifyStep()
    const input = document.getElementById('setup-verify') as HTMLInputElement

    fireEvent.change(input, { target: { value: 'kumo-ringo-kagi' } })
    fireEvent.click(screen.getByRole('button', { name: /初期設定を終えて、Kageroを開く/ }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText(/Step 01で決めたマスターパスワードと一致しません/)).toBeTruthy()
    expect(mocks.commitNewVault).not.toHaveBeenCalled()

    fireEvent.change(input, { target: { value: PASSWORD } })
    fireEvent.click(screen.getByRole('button', { name: /初期設定を終えて、Kageroを開く/ }))
    await waitFor(() => expect(mocks.commitNewVault).toHaveBeenCalledWith(fakeVault, fakeKey))
    expect(mocks.unlockVaultWithPassword).toHaveBeenLastCalledWith(fakeVault, PASSWORD)
  })

  it('lets the user choose a new password after a failed attempt and keeps the written-down recovery key', async () => {
    const { rk } = await goToVerifyStep()
    const newVault = { vault_id: 'vault-test-0001', version: 2 } as unknown as VaultDocument
    mocks.rewrapPendingVaultPassword.mockResolvedValue({ vault: newVault, vaultKey: fakeKey })
    expect(screen.queryByRole('button', { name: 'マスターパスワードを決め直す' })).toBeNull()

    fireEvent.change(document.getElementById('setup-verify') as HTMLInputElement, {
      target: { value: 'wrong-password-here' }
    })
    fireEvent.click(screen.getByRole('button', { name: /初期設定を終えて、Kageroを開く/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'マスターパスワードを決め直す' }))

    expect(
      await screen.findByRole('heading', { name: '01. マスターパスワードを決める' })
    ).toBeTruthy()
    const pwInput = document.getElementById('setup-pw') as HTMLInputElement
    expect(pwInput.value).toBe('')
    expect(mocks.commitNewVault).not.toHaveBeenCalled()

    fireEvent.change(pwInput, { target: { value: NEW_PASSWORD } })
    fireEvent.click(
      await screen.findByRole('checkbox', { name: 'マスターパスワードを紙に書き写しました' })
    )
    const next = screen.getByRole('button', { name: /次へ：緊急用リカバリーキーを保管/ })
    await waitFor(() => expect((next as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(next)

    // Only the password slot is re-wrapped: the same key stays valid and is not issued again
    await waitFor(() =>
      expect(mocks.rewrapPendingVaultPassword).toHaveBeenCalledWith(fakeVault, rk, NEW_PASSWORD)
    )
    expect(mocks.prepareNewVault).toHaveBeenCalledTimes(1)
    const written = (await screen.findByRole('checkbox', {
      name: '緊急用リカバリーキーを紙に書き写しました'
    })) as HTMLInputElement
    expect(written.checked).toBe(true)
  })

  it('returns from Step 02 to Step 01 with password restored and preserves the same recovery key when unchanged', async () => {
    const { blockTexts } = await goToRecoveryStep()

    fireEvent.click(screen.getByRole('button', { name: '戻る' }))
    expect(
      await screen.findByRole('heading', { name: '01. マスターパスワードを決める' })
    ).toBeTruthy()
    expect((document.getElementById('setup-pw') as HTMLInputElement).value).toBe(PASSWORD)
    const pwCheckbox = screen.getByRole('checkbox', {
      name: 'マスターパスワードを紙に書き写しました'
    }) as HTMLInputElement
    expect(pwCheckbox.checked).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: /次へ：緊急用リカバリーキーを保管/ }))
    const blocks = await screen.findByRole('list', { name: '緊急用リカバリーキー（ブロックごと）' })
    expect(Array.from(blocks.querySelectorAll('li')).map((li) => li.textContent)).toEqual(
      blockTexts
    )
    expect(mocks.prepareNewVault).toHaveBeenCalledTimes(1)
    expect(mocks.rewrapPendingVaultPassword).not.toHaveBeenCalled()

    fireEvent.click(
      screen.getByRole('checkbox', { name: '緊急用リカバリーキーを紙に書き写しました' })
    )
    fireEvent.click(screen.getByRole('button', { name: '次へ：マスターパスワードを思い出す' }))
    expect(
      await screen.findByRole('heading', { name: '03. マスターパスワードを思い出す' })
    ).toBeTruthy()
    expect(screen.queryByDisplayValue(PASSWORD)).toBeNull()
    expect(screen.queryByRole('list', { name: '緊急用リカバリーキー（ブロックごと）' })).toBeNull()
  })

  it('re-wraps only the password slot and keeps the same recovery key when password is edited after returning', async () => {
    const { rk, blockTexts } = await goToRecoveryStep()
    const updatedFakeVault = { vault_id: 'vault-test-0001', version: 2 } as unknown as VaultDocument
    const updatedFakeKey = { updated: true } as unknown as CryptoKey
    mocks.rewrapPendingVaultPassword.mockResolvedValue({
      vault: updatedFakeVault,
      vaultKey: updatedFakeKey
    })
    mocks.unlockVaultWithPassword.mockImplementation(async (vault: VaultDocument, pw: string) => {
      if (vault === updatedFakeVault && pw === NEW_PASSWORD) return updatedFakeKey
      throw new Error('DECRYPTION_FAILED')
    })

    fireEvent.click(screen.getByRole('button', { name: '戻る' }))
    expect(
      await screen.findByRole('heading', { name: '01. マスターパスワードを決める' })
    ).toBeTruthy()

    fireEvent.change(document.getElementById('setup-pw') as HTMLInputElement, {
      target: { value: NEW_PASSWORD }
    })
    const pwCheckbox = (await screen.findByRole('checkbox', {
      name: 'マスターパスワードを紙に書き写しました'
    })) as HTMLInputElement
    expect(pwCheckbox.checked).toBe(false)
    fireEvent.click(pwCheckbox)

    const next = screen.getByRole('button', { name: /次へ：緊急用リカバリーキーを保管/ })
    await waitFor(() => expect((next as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(next)

    await waitFor(() =>
      expect(mocks.rewrapPendingVaultPassword).toHaveBeenCalledWith(fakeVault, rk, NEW_PASSWORD)
    )
    expect(mocks.prepareNewVault).toHaveBeenCalledTimes(1)

    const blocks = await screen.findByRole('list', { name: '緊急用リカバリーキー（ブロックごと）' })
    expect(Array.from(blocks.querySelectorAll('li')).map((li) => li.textContent)).toEqual(
      blockTexts
    )

    fireEvent.click(
      screen.getByRole('checkbox', { name: '緊急用リカバリーキーを紙に書き写しました' })
    )
    fireEvent.click(screen.getByRole('button', { name: '次へ：マスターパスワードを思い出す' }))
    expect(
      await screen.findByRole('heading', { name: '03. マスターパスワードを思い出す' })
    ).toBeTruthy()

    fireEvent.change(document.getElementById('setup-verify') as HTMLInputElement, {
      target: { value: NEW_PASSWORD }
    })
    fireEvent.click(screen.getByRole('button', { name: /初期設定を終えて、Kageroを開く/ }))
    await waitFor(() =>
      expect(mocks.commitNewVault).toHaveBeenCalledWith(updatedFakeVault, updatedFakeKey)
    )
  })

  it('keeps pending vault when commitNewVault fails so the user can retry submission', async () => {
    await goToVerifyStep()
    mocks.commitNewVault
      .mockRejectedValueOnce(new Error('IndexedDB write failed'))
      .mockResolvedValueOnce(undefined)

    const input = document.getElementById('setup-verify') as HTMLInputElement
    fireEvent.change(input, { target: { value: PASSWORD } })
    fireEvent.click(screen.getByRole('button', { name: /初期設定を終えて、Kageroを開く/ }))

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getAllByText('IndexedDB write failed').length).toBeGreaterThan(0)
    expect(mocks.commitNewVault).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: /初期設定を終えて、Kageroを開く/ }))
    await waitFor(() => expect(mocks.commitNewVault).toHaveBeenCalledTimes(2))
    expect(mocks.commitNewVault).toHaveBeenLastCalledWith(fakeVault, fakeKey)
  })

  it('returns from Step 03 to Step 02 and Step 01 preserving state, then verifies with unlockVaultWithPassword', async () => {
    const { blockTexts } = await goToRecoveryStep()
    fireEvent.click(
      screen.getByRole('checkbox', { name: '緊急用リカバリーキーを紙に書き写しました' })
    )
    fireEvent.click(screen.getByRole('button', { name: '次へ：マスターパスワードを思い出す' }))
    expect(
      await screen.findByRole('heading', { name: '03. マスターパスワードを思い出す' })
    ).toBeTruthy()

    // Step 03 -> Step 02
    fireEvent.click(screen.getByRole('button', { name: '戻る' }))
    const blocks = await screen.findByRole('list', { name: '緊急用リカバリーキー（ブロックごと）' })
    expect(Array.from(blocks.querySelectorAll('li')).map((li) => li.textContent)).toEqual(
      blockTexts
    )
    const rkCheckbox = screen.getByRole('checkbox', {
      name: '緊急用リカバリーキーを紙に書き写しました'
    }) as HTMLInputElement
    expect(rkCheckbox.checked).toBe(true)

    // Step 02 -> Step 01
    fireEvent.click(screen.getByRole('button', { name: '戻る' }))
    expect(
      await screen.findByRole('heading', { name: '01. マスターパスワードを決める' })
    ).toBeTruthy()
    expect((document.getElementById('setup-pw') as HTMLInputElement).value).toBe(PASSWORD)
    const pwCheckbox = screen.getByRole('checkbox', {
      name: 'マスターパスワードを紙に書き写しました'
    }) as HTMLInputElement
    expect(pwCheckbox.checked).toBe(true)

    // Step 01 -> Step 02 -> Step 03 without editing
    fireEvent.click(screen.getByRole('button', { name: /次へ：緊急用リカバリーキーを保管/ }))
    await screen.findByRole('list', { name: '緊急用リカバリーキー（ブロックごと）' })
    expect(mocks.prepareNewVault).toHaveBeenCalledTimes(1)
    expect(mocks.rewrapPendingVaultPassword).not.toHaveBeenCalled()

    fireEvent.click(
      screen.getByRole('checkbox', { name: '緊急用リカバリーキーを紙に書き写しました' })
    )
    fireEvent.click(screen.getByRole('button', { name: '次へ：マスターパスワードを思い出す' }))
    expect(
      await screen.findByRole('heading', { name: '03. マスターパスワードを思い出す' })
    ).toBeTruthy()

    fireEvent.change(document.getElementById('setup-verify') as HTMLInputElement, {
      target: { value: PASSWORD }
    })
    fireEvent.click(screen.getByRole('button', { name: /初期設定を終えて、Kageroを開く/ }))
    await waitFor(() => expect(mocks.commitNewVault).toHaveBeenCalledWith(fakeVault, fakeKey))
    expect(mocks.unlockVaultWithPassword).toHaveBeenLastCalledWith(fakeVault, PASSWORD)
  })

  it('shows welcome features and restore links first, then navigates to Step 01 and back', async () => {
    render(
      <ToastProvider>
        <SetupVaultFlow />
      </ToastProvider>
    )

    expect(screen.getByRole('region', { name: 'Kageroの特長' })).toBeTruthy()
    expect(screen.getByText('Google Driveから引き継ぐ')).toBeTruthy()
    expect(screen.getByText(/バックアップ（.kagero.json）から戻す/)).toBeTruthy()
    expect(screen.queryByText('Step')).toBeNull()
    expect(document.getElementById('setup-pw')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '新しく始める' }))
    expect(
      await screen.findByRole('heading', { name: '01. マスターパスワードを決める' })
    ).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Kageroの特長' })).toBeNull()
    expect(screen.getByText('Step')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '戻る' }))
    expect(await screen.findByRole('region', { name: 'Kageroの特長' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '新しく始める' })).toBeTruthy()
  })
})
