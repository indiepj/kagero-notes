import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '@/context/ToastContext'
import { recoveryKeyInputHint } from '../recoveryKit'
import { SetupVaultFlow } from '../SetupVaultFlow'

vi.mock('@/context/VaultContext', () => ({
  useVault: () => ({
    prepareNewVault: vi.fn(),
    commitNewVault: vi.fn(),
    importReplaceBackup: vi.fn(),
    connectGoogleDrive: vi.fn()
  })
}))

describe('setup caution', () => {
  it('recommends writing the master password on paper and keeping it with the recovery key', () => {
    render(
      <ToastProvider>
        <SetupVaultFlow />
      </ToastProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: '新しく始める' }))
    const note = screen
      .getAllByRole('note')
      .find((n) => n.textContent?.includes('マスターパスワード'))
    expect(note?.textContent).toContain('Kageroはマスターパスワードをどこにも保存しません')
    expect(note?.textContent).toContain('紙に書き写して')
    expect(note?.textContent).toContain('一緒に、金庫などに保管してください')
    expect(note?.textContent).not.toContain('唯一の復旧手段')
  })
})

describe('recoveryKeyInputHint', () => {
  it('tells the user hyphens, spaces and case do not matter', () => {
    expect(recoveryKeyInputHint()).toContain('ハイフンや空白は、あってもなくてもかまいません')
  })
})
