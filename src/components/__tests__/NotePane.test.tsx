import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ConfirmProvider } from '@/context/ConfirmContext'
import { ToastProvider } from '@/context/ToastContext'
import type { DecryptedNote } from '@/lib/decryptedNote'
import { NotePane } from '../NotePane'
import { PrivacyOverlay } from '../PrivacyOverlay'

const mockSaveNote = vi.fn()
const mockSoftDeleteNote = vi.fn()
const mockPermanentlyDeleteNote = vi.fn()
const mockLoadNoteRevisions = vi.fn().mockResolvedValue([])
const mockRestoreFromRevision = vi.fn()

vi.mock('@/context/VaultContext', () => ({
  useVault: () => ({
    saveNote: mockSaveNote,
    softDeleteNote: mockSoftDeleteNote,
    permanentlyDeleteNote: mockPermanentlyDeleteNote,
    loadNoteRevisions: mockLoadNoteRevisions,
    restoreFromRevision: mockRestoreFromRevision
  })
}))

describe('NotePane & PrivacyOverlay security', () => {
  const sampleNote: DecryptedNote = {
    id: 'note-sec-1',
    title: '口座メモ',
    content: '- **Pass**: `SuperSecret!99`',
    pinned: false,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
    deleted_at: null,
    sync_status: 'synced'
  }

  beforeEach(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: vi.fn().mockResolvedValue(undefined)
      },
      configurable: true
    })
  })

  const renderNote = (note: DecryptedNote | null = sampleNote) =>
    render(
      <ToastProvider>
        <ConfirmProvider>
          <NotePane note={note} layout="screen" onClose={vi.fn()} onSaved={vi.fn()} />
        </ConfirmProvider>
      </ToastProvider>
    )

  it('H-1: copies a hidden value without showing it, in the note or in the toast', async () => {
    const { container } = renderNote()
    expect(container.innerHTML).not.toContain('SuperSecret!99')

    fireEvent.click(screen.getByRole('button', { name: 'Passをコピー' }))
    expect(await screen.findByText('Passをコピーしました')).toBeTruthy()
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('SuperSecret!99')
    expect(container.innerHTML).not.toContain('SuperSecret!99')
  })

  it('shows a value only between 見る and 隠す, and never copies it for that', () => {
    renderNote()
    fireEvent.click(screen.getByRole('button', { name: 'Passを見る' }))
    expect(screen.getByText('SuperSecret!99')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Passを隠す' }))
    expect(screen.queryByText('SuperSecret!99')).toBeNull()
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled()
  })

  it('does not offer to write over a note that could not be read', () => {
    renderNote({ ...sampleNote, decryptionError: true })
    expect(screen.queryByRole('button', { name: '書き直す' })).toBeNull()
  })

  it('deletes a note that cannot be read for good, but only after asking', async () => {
    renderNote({ ...sampleNote, decryptionError: true })
    const press = () => fireEvent.click(screen.getByRole('button', { name: '完全に消す' }))
    press()
    const sheet = await screen.findByRole('alertdialog')
    expect(sheet.textContent).toContain('元に戻せず')
    fireEvent.click(screen.getByRole('button', { name: '消さない' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(mockPermanentlyDeleteNote).not.toHaveBeenCalled()

    press()
    const again = await screen.findByRole('alertdialog')
    fireEvent.click(within(again).getByRole('button', { name: '完全に消す' }))
    await waitFor(() => expect(mockPermanentlyDeleteNote).toHaveBeenCalledWith('note-sec-1'))
    expect(mockSoftDeleteNote).not.toHaveBeenCalled()
  })

  it('lists earlier versions with their values hidden, and asks before going back', async () => {
    mockLoadNoteRevisions.mockResolvedValueOnce([
      {
        rev_id: 1,
        saved_at: '2026-12-02T00:00:00.000Z',
        reason: 'before_edit',
        payload: { title: '口座メモ', content: '- **Pass**: `OldSecret`' }
      }
    ])
    mockRestoreFromRevision.mockResolvedValueOnce({
      ...sampleNote,
      content: '- **Pass**: `OldSecret`'
    })
    const { container } = renderNote()
    fireEvent.click(await screen.findByRole('button', { name: '書き直す前の内容を見る' }))
    const back = await screen.findByRole('button', { name: 'この内容に戻す' })
    expect(container.innerHTML).not.toContain('OldSecret')

    fireEvent.click(back)
    fireEvent.click(await screen.findByRole('button', { name: '戻す' }))
    await waitFor(() => expect(mockRestoreFromRevision).toHaveBeenCalledTimes(1))
    fireEvent.click(await screen.findByRole('button', { name: 'Passをコピー' }))
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('OldSecret')
  })

  it('offers the history only when there is one', async () => {
    renderNote()
    await waitFor(() => expect(mockLoadNoteRevisions).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: '書き直す前の内容を見る' })).toBeNull()
  })

  it('hides the notes behind an opaque screen even where the haze cannot be drawn', () => {
    // happy-dom has no WebGL, like a browser that has turned it off
    const onDismiss = vi.fn()
    render(<PrivacyOverlay visible={true} locks={true} onDismiss={onDismiss} />)
    const overlay = screen.getByRole('dialog', { name: 'プライバシー保護画面' })
    expect(overlay.className).toContain('vault-backdrop')
    expect(overlay.className).toContain('inset-0')
    expect(screen.getByAltText('Kagero').style.opacity).toBe('')
    fireEvent.click(overlay)
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('H-2: renders PrivacyOverlay above modals, toasts, and update banners (z-[90])', () => {
    render(<PrivacyOverlay visible={true} locks={true} onDismiss={vi.fn()} />)
    const overlay = screen.getByRole('dialog', { name: 'プライバシー保護画面' })
    expect(overlay.className).toContain('z-[90]')
  })
})
