import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '@/context/ToastContext'
import { sampleNotes } from '@/lib/sampleNotes'
import { TestDataPanel } from '../TestDataPanel'

const saveNote = vi.fn().mockResolvedValue({})
vi.mock('@/context/VaultContext', () => ({ useVault: () => ({ saveNote }) }))

describe('TestDataPanel', () => {
  it('adds ten notes with one press', async () => {
    render(
      <ToastProvider>
        <TestDataPanel />
      </ToastProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: '10件追加する' }))
    expect(await screen.findByText('10件のメモを追加しました')).toBeTruthy()
    expect(saveNote).toHaveBeenCalledTimes(10)
  })

  it('has the same ten notes in both languages', () => {
    expect(sampleNotes('ja')).toHaveLength(10)
    expect(sampleNotes('en')).toHaveLength(10)
  })
})
