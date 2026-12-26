import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { PrivacyOverlay } from '../PrivacyOverlay'

function Screen({ locks }: { locks: boolean }) {
  const [covered, setCovered] = useState(false)
  return (
    <>
      <PrivacyOverlay visible={covered} locks={locks} onDismiss={() => setCovered(false)} />
      <input aria-label="題名" />
      <button type="button" onClick={() => setCovered(true)}>
        cover
      </button>
    </>
  )
}

describe('PrivacyOverlay', () => {
  it('gives the focus back, and keeps the key that uncovers from what lies below', () => {
    const below = vi.fn()
    window.addEventListener('keydown', below)
    render(<Screen locks={false} />)
    const input = screen.getByLabelText('題名')
    input.focus()
    fireEvent.click(screen.getByRole('button', { name: 'cover' }))
    const cover = screen.getByRole('dialog')
    expect(document.activeElement).toBe(cover)

    // false: the default action, such as typing the letter, was prevented
    expect(fireEvent.keyDown(cover, { key: 'Escape' })).toBe(false)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(input)
    expect(below).not.toHaveBeenCalled()
    window.removeEventListener('keydown', below)
  })

  it('speaks of locking only where something is open', () => {
    const { unmount } = render(<PrivacyOverlay visible locks onDismiss={vi.fn()} />)
    expect(screen.getByText(/自動でロックします/)).toBeTruthy()
    unmount()
    render(<PrivacyOverlay visible locks={false} onDismiss={vi.fn()} />)
    expect(screen.queryByText(/自動でロックします/)).toBeNull()
  })
})
