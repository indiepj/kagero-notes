import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useVisualViewportFrame } from '../useVisualViewportFrame'

class FakeVisualViewport extends EventTarget {
  height = 800
  offsetTop = 0
}

describe('useVisualViewportFrame', () => {
  let vv: FakeVisualViewport
  const originalVv = window.visualViewport
  const originalWidth = window.innerWidth

  beforeEach(() => {
    vv = new FakeVisualViewport()
    Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true })
    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true })
  })

  afterEach(() => {
    Object.defineProperty(window, 'visualViewport', { value: originalVv, configurable: true })
    Object.defineProperty(window, 'innerWidth', { value: originalWidth, configurable: true })
  })

  it('follows the visible area when the keyboard opens and the page is scrolled', () => {
    const { result } = renderHook(() => useVisualViewportFrame(true))
    expect(result.current).toEqual({ height: 800, offsetTop: 0 })

    act(() => {
      vv.height = 420
      vv.dispatchEvent(new Event('resize'))
    })
    expect(result.current).toEqual({ height: 420, offsetTop: 0 })

    // iOS scrolls the layout viewport to reveal the focused field
    act(() => {
      vv.offsetTop = 260
      vv.dispatchEvent(new Event('scroll'))
    })
    expect(result.current).toEqual({ height: 420, offsetTop: 260 })
  })

  it('returns null on wide screens and when inactive', () => {
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true })
    expect(renderHook(() => useVisualViewportFrame(true)).result.current).toBeNull()

    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true })
    expect(renderHook(() => useVisualViewportFrame(false)).result.current).toBeNull()
  })
})
