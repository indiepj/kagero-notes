import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useModalBackHandler } from '../useModalBackHandler'

function BackHarness({ id, active, onBack }: { id: string; active: boolean; onBack: () => void }) {
  useModalBackHandler(active, id, onBack)
  return null
}

/**
 * Minimal session history model. jsdom's history navigation is asynchronous and
 * its popstate events drop `state`, so pushState/go are replaced with a stack
 * whose go() calls stay pending until flushBacks() runs them.
 */
let stack: unknown[] = []
let pendingGo: number[] = []

function dispatchPop(state: unknown) {
  // The test environment's PopStateEvent drops `state`, so attach it explicitly
  const event = new Event('popstate')
  Object.defineProperty(event, 'state', { value: state })
  window.dispatchEvent(event)
}

/** The user presses back (or swipes back). */
function userBack() {
  act(() => {
    stack.pop()
    dispatchPop(stack[stack.length - 1] ?? null)
  })
}

/** Lets scheduled history.go() calls run, then lands each of them. */
function flushBacks() {
  act(() => {
    vi.runOnlyPendingTimers()
    while (pendingGo.length > 0) {
      const delta = pendingGo.shift()!
      stack.splice(stack.length + delta)
      dispatchPop(stack[stack.length - 1] ?? null)
    }
  })
}

function topModal(): string | undefined {
  return (stack[stack.length - 1] as { kageroModal?: string } | null)?.kageroModal
}

describe('useModalBackHandler', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    stack = [null]
    pendingGo = []
    vi.spyOn(window.history, 'pushState').mockImplementation((state: unknown) => {
      stack.push(state)
    })
    vi.spyOn(window.history, 'state', 'get').mockImplementation(() => stack[stack.length - 1])
    vi.spyOn(window.history, 'go').mockImplementation((delta?: number) => {
      pendingGo.push(delta ?? 0)
    })
  })

  afterEach(() => {
    // Unmount and settle history so the hook's shared state starts clean next time
    cleanup()
    flushBacks()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('closes only the topmost of nested modals on back', () => {
    const outerBack = vi.fn()
    const innerBack = vi.fn()
    render(
      <>
        <BackHarness id="outer" active={true} onBack={outerBack} />
        <BackHarness id="inner" active={true} onBack={innerBack} />
      </>
    )

    userBack()

    expect(innerBack).toHaveBeenCalledTimes(1)
    expect(outerBack).not.toHaveBeenCalled()
  })

  it('closes only the topmost of three nested modals on back', () => {
    const backs = [vi.fn(), vi.fn(), vi.fn()]
    render(
      <>
        <BackHarness id="a" active={true} onBack={backs[0]!} />
        <BackHarness id="b" active={true} onBack={backs[1]!} />
        <BackHarness id="c" active={true} onBack={backs[2]!} />
      </>
    )

    userBack()

    expect(backs[2]).toHaveBeenCalledTimes(1)
    expect(backs[1]).not.toHaveBeenCalled()
    expect(backs[0]).not.toHaveBeenCalled()
  })

  it('keeps the outer entry in history while an inner modal opens and closes', () => {
    const outerBack = vi.fn()
    const { rerender } = render(<BackHarness id="outer" active={true} onBack={outerBack} />)
    expect(topModal()).toBe('outer')

    rerender(
      <>
        <BackHarness id="outer" active={true} onBack={outerBack} />
        <BackHarness id="inner" active={true} onBack={vi.fn()} />
      </>
    )
    expect(topModal()).toBe('inner')

    // Inner closes from its own UI: only its own entry is removed
    rerender(<BackHarness id="outer" active={true} onBack={outerBack} />)
    flushBacks()

    expect(topModal()).toBe('outer')
    expect(outerBack).not.toHaveBeenCalled()
  })

  it('removes both entries in one navigation when stacked modals close back to back', () => {
    // e.g. confirming "discard changes?" closes the confirm sheet, then the editor
    const { rerender } = render(
      <>
        <BackHarness id="editor" active={true} onBack={vi.fn()} />
        <BackHarness id="confirm" active={true} onBack={vi.fn()} />
      </>
    )
    rerender(<BackHarness id="editor" active={true} onBack={vi.fn()} />)
    rerender(<BackHarness id="editor" active={false} onBack={vi.fn()} />)
    flushBacks()

    expect(window.history.go).toHaveBeenCalledTimes(1)
    expect(window.history.go).toHaveBeenCalledWith(-2)
    expect(stack).toEqual([null])
  })

  it('waits for a pending back before pushing when one modal replaces another', () => {
    // e.g. the master password guide closes and the passphrase sheet opens
    const sheetBack = vi.fn()
    const { rerender } = render(<BackHarness id="guide" active={true} onBack={vi.fn()} />)

    rerender(<BackHarness id="sheet" active={true} onBack={sheetBack} />)
    expect(stack).toEqual([null, expect.objectContaining({ kageroModal: 'guide' })])

    flushBacks()

    expect(stack).toEqual([null, expect.objectContaining({ kageroModal: 'sheet' })])
    expect(sheetBack).not.toHaveBeenCalled()

    userBack()
    expect(sheetBack).toHaveBeenCalledTimes(1)
  })

  it('re-pushes its entry when onBack keeps the modal open', () => {
    // e.g. the user cancels the "discard unsaved changes?" confirm
    const onBack = vi.fn()
    render(<BackHarness id="editor" active={true} onBack={onBack} />)

    userBack()

    expect(onBack).toHaveBeenCalledTimes(1)
    expect(topModal()).toBe('editor')
  })

  it('removes the re-pushed entry when onBack closes the modal', () => {
    let active = true
    const { rerender } = render(
      <BackHarness id="editor" active={active} onBack={() => (active = false)} />
    )

    userBack()
    rerender(<BackHarness id="editor" active={active} onBack={() => {}} />)
    flushBacks()

    expect(stack).toEqual([null])
  })
})
