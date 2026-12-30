import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ConfirmProvider } from '@/context/ConfirmContext'
import { ToastProvider } from '@/context/ToastContext'
import { SCENES } from '@/lib/passphrase/scene'
import { PassphraseGenerator } from '../PassphraseGenerator'
import { SetupVaultFlow } from '../SetupVaultFlow'

vi.mock('@/context/VaultContext', () => ({
  useVault: () => ({
    prepareNewVault: vi.fn(),
    commitNewVault: vi.fn(),
    importReplaceBackup: vi.fn(),
    connectGoogleDrive: vi.fn()
  })
}))

const SIX_WORDS = /^[a-z]{3,10}(-[a-z]{3,10}){5}$/

describe('PassphraseGenerator', () => {
  it('fills the setup password with a 6-word passphrase and tells the user it will be checked from memory', async () => {
    render(
      <ToastProvider>
        <ConfirmProvider>
          {' '}
          <SetupVaultFlow />
        </ConfirmProvider>
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: '新しく始める' }))
    fireEvent.click(screen.getByRole('button', { name: 'ランダムな単語で作る' }))
    expect(await screen.findByRole('dialog', { name: 'マスターパスワードの候補' })).toBeTruthy()
    const value = (await screen.findByTestId('passphrase-value')).textContent ?? ''
    expect(value).toMatch(SIX_WORDS)

    fireEvent.click(screen.getByRole('button', { name: 'マスターパスワードにする' }))
    expect(screen.queryByRole('dialog', { name: 'マスターパスワードの候補' })).toBeNull()

    const pw = document.getElementById('setup-pw') as HTMLInputElement
    expect(pw.value).toBe(value)
    expect(pw.type).toBe('text')
    // 初期設定には確認欄がない（Step 03 で見ずに入力して照合する）
    expect(document.getElementById('setup-confirm')).toBeNull()
    expect(screen.queryByText(/最後の確認で/)).toBeNull()
    expect(screen.queryByText(/確認欄は/)).toBeNull()
  })

  it('puts the words in a sentence, and changes only the sentence when asked', async () => {
    render(<PassphraseGenerator onUse={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'ランダムな単語で作る' }))
    const value = (await screen.findByTestId('passphrase-value')).textContent
    const scene = screen.getByTestId('passphrase-scene')
    const words = () => [...scene.querySelectorAll('strong')].map((w) => w.textContent)
    const [first, before] = [scene.textContent, words()]
    expect(before).toHaveLength(6)

    for (let i = 0; i < SCENES.length; i++) {
      fireEvent.click(screen.getByRole('button', { name: '別の文にする' }))
      if (i < SCENES.length - 1) expect(scene.textContent).not.toBe(first)
      expect(words()).toEqual(before)
      expect(screen.getByTestId('passphrase-value').textContent).toBe(value)
    }
    expect(scene.textContent).toBe(first)
  })

  it('warns after too many redraws and can be closed', async () => {
    const onUse = vi.fn()
    render(<PassphraseGenerator onUse={onUse} />)

    fireEvent.click(screen.getByRole('button', { name: 'ランダムな単語で作る' }))
    await screen.findByTestId('passphrase-value')
    expect(screen.queryByText(/引き直しは数回まで/)).toBeNull()

    for (let i = 0; i < 5; i++) {
      const before = screen.getByTestId('passphrase-value').textContent
      fireEvent.click(screen.getByRole('button', { name: '引き直す' }))
      await vi.waitFor(() => {
        expect(screen.getByTestId('passphrase-value').textContent).not.toBe(before)
      })
    }
    expect(screen.getByText(/引き直しは数回まで/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'マスターパスワードの候補を閉じる' }))
    expect(screen.queryByTestId('passphrase-value')).toBeNull()
    expect(onUse).not.toHaveBeenCalled()
  })

  it('renders in a z-[60] modal below PrivacyOverlay and closes on Escape', async () => {
    render(<PassphraseGenerator onUse={vi.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: 'ランダムな単語で作る' }))
    const dialog = await screen.findByRole('dialog', { name: 'マスターパスワードの候補' })
    expect(dialog.parentElement?.className).toContain('z-[60]')

    // It listens for the key a moment after it is drawn
    await vi.waitFor(() => {
      fireEvent.keyDown(window, { key: 'Escape' })
      expect(screen.queryByRole('dialog', { name: 'マスターパスワードの候補' })).toBeNull()
    })
  })
})
