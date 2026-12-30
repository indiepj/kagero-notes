import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '@/context/ToastContext'
import { MasterPasswordGuideModal } from '../MasterPasswordGuideModal'
import { SetupVaultFlow } from '../SetupVaultFlow'

vi.mock('@/context/VaultContext', () => ({
  useVault: () => ({
    prepareNewVault: vi.fn(),
    commitNewVault: vi.fn(),
    importReplaceBackup: vi.fn(),
    connectGoogleDrive: vi.fn()
  })
}))

const guide = () => screen.getByRole('dialog', { name: 'マスターパスワードの作り方' })

describe('MasterPasswordGuideModal', () => {
  it('opens from SetupVaultFlow, and closes via Escape and close button', () => {
    render(
      <ToastProvider>
        <SetupVaultFlow />
      </ToastProvider>
    )

    expect(screen.getByText('秘密を書くためのメモ帳')).toBeTruthy()
    expect(screen.getByText('エンドツーエンド暗号化')).toBeTruthy()
    expect(screen.getByText('スマホでもパソコンでも使える')).toBeTruthy()
    expect(screen.getByText('オフラインでも使える')).toBeTruthy()
    expect(screen.getByText('仕組みを公開している')).toBeTruthy()
    // 特長アイコンは4点とも同じ大きさの画像（SVG）で、装飾扱い（alt=""）
    const features = screen.getByRole('region', { name: 'Kageroの特長' })
    const icons = features.querySelectorAll('.kagero-feature-badge > img')
    expect(icons).toHaveLength(4)
    for (const img of icons) {
      expect(img.getAttribute('alt')).toBe('')
      expect(img.getAttribute('width')).toBe('60')
    }

    fireEvent.click(screen.getByRole('button', { name: '新しく始める' }))
    expect(screen.getByText('Step')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'おすすめの作り方' }))

    const dialog = screen.getByRole('dialog', { name: 'マスターパスワードの作り方' })
    expect(dialog).toBeTruthy()
    expect(screen.getByText('避けたいもの')).toBeTruthy()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'マスターパスワードの作り方' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'おすすめの作り方' }))
    fireEvent.click(within(guide()).getByRole('button', { name: '閉じる' }))
    expect(screen.queryByRole('dialog', { name: 'マスターパスワードの作り方' })).toBeNull()
  })

  it('uses z-[60] overlay so it stays below PrivacyOverlay (z-[90])', () => {
    render(<MasterPasswordGuideModal onClose={vi.fn()} onStartGenerate={vi.fn()} />)
    const dialog = screen.getByRole('dialog', { name: 'マスターパスワードの作り方' })
    expect(dialog.parentElement?.className).toContain('z-[60]')
  })

  it('launches PassphraseGenerator directly from the guide', async () => {
    render(
      <ToastProvider>
        <SetupVaultFlow />
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: '新しく始める' }))
    fireEvent.click(screen.getByRole('button', { name: 'おすすめの作り方' }))
    fireEvent.click(within(guide()).getByRole('button', { name: 'ランダムな単語で作る' }))

    expect(screen.queryByRole('dialog', { name: 'マスターパスワードの作り方' })).toBeNull()
    expect(await screen.findByTestId('passphrase-value')).toBeTruthy()
  })
})
