import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DriveHandoverNotice } from '../DriveHandoverNotice'

const start = {
  syncError: null as string | null,
  cloudSyncState: 'idle',
  googleConnected: false,
  googleAccountEmail: null as string | null,
  lastSyncAt: null as string | null,
  connectGoogleDrive: vi.fn(),
  syncNow: vi.fn()
}
let vault = start
vi.mock('@/context/VaultContext', () => ({ useVault: () => vault }))

describe('DriveHandoverNotice', () => {
  beforeEach(() => vi.clearAllMocks())
  const show = (state: Partial<typeof start>) => {
    vault = { ...start, ...state }
    return render(<DriveHandoverNotice />)
  }

  it('says nothing to someone who has just arrived', () => {
    expect(show({}).container.innerHTML).toBe('')
  })

  it('says why the connection failed, and connects again', () => {
    show({ syncError: '許可されなかった', cloudSyncState: 'error' })
    expect(screen.getByRole('alert').textContent).toContain('許可されなかった')
    fireEvent.click(screen.getByRole('button', { name: 'もう一度試す' }))
    expect(vault.connectGoogleDrive).toHaveBeenCalled()
  })

  it('only reads again when the connection itself is fine', () => {
    show({ syncError: '503', cloudSyncState: 'error', googleConnected: true })
    fireEvent.click(screen.getByRole('button', { name: 'もう一度試す' }))
    expect(vault.syncNow).toHaveBeenCalled()
    expect(vault.connectGoogleDrive).not.toHaveBeenCalled()
  })

  it('names the account when it holds no Kagero data, and offers another', () => {
    show({ googleConnected: true, lastSyncAt: '2026-12-26', googleAccountEmail: 'a@example.com' })
    expect(screen.getByRole('alert').textContent).toContain('（a@example.com）には、')
    fireEvent.click(screen.getByRole('button', { name: '別のアカウントでつなぐ' }))
    expect(vault.connectGoogleDrive).toHaveBeenCalled()
  })
})
