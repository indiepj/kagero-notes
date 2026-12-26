import { fireEvent, render, screen } from '@testing-library/react'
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

describe('MasterPasswordGuideModal', () => {
  it('opens from SetupVaultFlow, renders infographic sections, and closes via Escape and close button', () => {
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

    const dialog = screen.getByRole('dialog', { name: 'マスターパスワード作成ガイド' })
    expect(dialog).toBeTruthy()
    expect(screen.getByText('3ステップで作るパスフレーズ')).toBeTruthy()
    expect(screen.getByText('避けたい作り方')).toBeTruthy()
    expect(screen.getByText(/この例は使わないでください/)).toBeTruthy()
    expect(screen.queryByText(/Penguin_Sorawotonde/)).toBeNull()
    expect(screen.getByText('覚え方と扱い方のコツ')).toBeTruthy()
    expect(screen.getByText('ブラウザには保存しない')).toBeTruthy()
    expect(screen.queryByText('方式比較チャート')).toBeNull()
    expect(screen.queryByText('NG')).toBeNull()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'マスターパスワード作成ガイド' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'おすすめの作り方' }))
    fireEvent.click(screen.getByRole('button', { name: 'ガイドを閉じる' }))
    expect(screen.queryByRole('dialog', { name: 'マスターパスワード作成ガイド' })).toBeNull()
  })

  it('uses z-[60] overlay so it stays below PrivacyOverlay (z-[90])', () => {
    render(<MasterPasswordGuideModal onClose={vi.fn()} onStartGenerate={vi.fn()} />)
    const dialog = screen.getByRole('dialog', { name: 'マスターパスワード作成ガイド' })
    expect(dialog.parentElement?.className).toContain('z-[60]')
  })

  it('launches PassphraseGenerator directly from Step 1 of the guide', async () => {
    render(
      <ToastProvider>
        <SetupVaultFlow />
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: '新しく始める' }))
    fireEvent.click(screen.getByRole('button', { name: 'おすすめの作り方' }))
    fireEvent.click(screen.getByRole('button', { name: '今すぐランダムな単語で作る' }))

    expect(screen.queryByRole('dialog', { name: 'マスターパスワード作成ガイド' })).toBeNull()
    expect(await screen.findByTestId('passphrase-value')).toBeTruthy()
  })
})
