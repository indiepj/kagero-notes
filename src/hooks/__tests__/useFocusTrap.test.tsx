import { fireEvent, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { describe, expect, it } from 'vitest'
import { useFocusTrap } from '../useFocusTrap'

function TrapHarness({ active }: { active: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useFocusTrap(ref, active)

  return (
    <div>
      <button type="button">Outside</button>
      <div ref={ref} role="dialog" aria-label="テストダイアログ">
        <button type="button">First</button>
        <button type="button">Last</button>
      </div>
    </div>
  )
}

describe('useFocusTrap', () => {
  it('wraps Tab and Shift+Tab focus within the dialog and restores focus on close', () => {
    const { rerender } = render(<TrapHarness active={false} />)
    const outsideBtn = screen.getByRole('button', { name: 'Outside' })
    outsideBtn.focus()
    expect(document.activeElement).toBe(outsideBtn)

    rerender(<TrapHarness active={true} />)
    const firstBtn = screen.getByRole('button', { name: 'First' })
    const lastBtn = screen.getByRole('button', { name: 'Last' })

    // jsdom reports offsetParent === null unless mocked; define it for visibility check
    for (const el of [firstBtn, lastBtn]) {
      Object.defineProperty(el, 'offsetParent', { value: document.body, configurable: true })
    }

    lastBtn.focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(firstBtn)

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(lastBtn)

    rerender(<TrapHarness active={false} />)
    expect(document.activeElement).toBe(outsideBtn)
  })

  it('leaves Tab alone while focus is inside another modal stacked above', () => {
    render(
      <>
        <TrapHarness active={true} />
        <div role="alertdialog" aria-modal="true" aria-label="確認">
          <button type="button">Cancel</button>
        </div>
      </>
    )
    const cancelBtn = screen.getByRole('button', { name: 'Cancel' })
    cancelBtn.focus()

    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
    document.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(cancelBtn)
  })
})
