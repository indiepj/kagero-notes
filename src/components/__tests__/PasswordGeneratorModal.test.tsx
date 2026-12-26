import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '@/context/ToastContext'
import { PasswordGeneratorModal } from '../PasswordGeneratorModal'

describe('PasswordGeneratorModal', () => {
  it('closes on Escape without letting the key reach handlers below it', () => {
    const onClose = vi.fn()
    const below = vi.fn()
    window.addEventListener('keydown', below)
    render(
      <ToastProvider>
        <PasswordGeneratorModal open={true} onClose={onClose} onInsert={vi.fn()} />
      </ToastProvider>
    )

    fireEvent.keyDown(screen.getByRole('dialog', { name: 'パスワードを作る' }), { key: 'Escape' })

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(below).not.toHaveBeenCalled()
    window.removeEventListener('keydown', below)
  })
})
