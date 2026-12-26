import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useInactivityTimer } from '../useInactivityTimer'

describe('useInactivityTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-03T12:00:00.000Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows privacy overlay at 30s and locks vault at 5min', () => {
    const onLock = vi.fn()
    const { result } = renderHook(() =>
      useInactivityTimer({
        enabled: true,
        overlayTimeoutMs: 30_000,
        lockTimeoutMs: 300_000,
        onLock
      })
    )

    expect(result.current.showOverlay).toBe(false)
    expect(onLock).not.toHaveBeenCalled()

    // Advance 30s -> overlay appears, not locked yet
    act(() => {
      vi.advanceTimersByTime(30_000)
    })
    expect(result.current.showOverlay).toBe(true)
    expect(onLock).not.toHaveBeenCalled()

    // Advance remaining 4m30s -> auto-lock triggers and overlay clears
    act(() => {
      vi.advanceTimersByTime(270_000)
    })
    expect(onLock).toHaveBeenCalledTimes(1)
    expect(result.current.showOverlay).toBe(false)
  })

  it('only covers the screen where there is nothing to lock', () => {
    const onLock = vi.fn()
    const { result } = renderHook(() =>
      useInactivityTimer({ enabled: true, lockTimeoutMs: Number.POSITIVE_INFINITY, onLock })
    )
    act(() => void vi.advanceTimersByTime(29_000))
    expect(result.current.showOverlay).toBe(false)
    act(() => void vi.advanceTimersByTime(3_600_000))
    expect(result.current.showOverlay).toBe(true)
    expect(onLock).not.toHaveBeenCalled()
  })

  it('dismisses overlay and resets timers on user resume before lock deadline', () => {
    const onLock = vi.fn()
    const { result } = renderHook(() =>
      useInactivityTimer({
        enabled: true,
        overlayTimeoutMs: 30_000,
        lockTimeoutMs: 300_000,
        onLock
      })
    )

    act(() => {
      vi.advanceTimersByTime(30_000)
    })
    expect(result.current.showOverlay).toBe(true)

    act(() => {
      result.current.dismissOverlay()
    })
    expect(result.current.showOverlay).toBe(false)

    // Another 29s should NOT show overlay yet
    act(() => {
      vi.advanceTimersByTime(29_000)
    })
    expect(result.current.showOverlay).toBe(false)
    expect(onLock).not.toHaveBeenCalled()
  })

  it('locks immediately on visibilitychange if wall-clock sleep exceeded lockTimeoutMs', () => {
    const onLock = vi.fn()
    renderHook(() =>
      useInactivityTimer({
        enabled: true,
        overlayTimeoutMs: 30_000,
        lockTimeoutMs: 300_000,
        onLock
      })
    )

    // Simulate laptop sleep: jump system clock by 10 minutes without advancing JS timers
    vi.setSystemTime(new Date('2026-12-03T12:10:00.000Z'))
    Object.defineProperty(document, 'visibilityState', {
      value: 'visible',
      configurable: true
    })

    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    expect(onLock).toHaveBeenCalledTimes(1)
  })

  it('locks after a sleep that fires no event, and does not let the first move put it off', () => {
    const start = () => {
      vi.setSystemTime(new Date('2026-12-03T12:00:00.000Z'))
      const onLock = vi.fn()
      const { unmount } = renderHook(() => useInactivityTimer({ enabled: true, onLock }))
      // Eight hours pass, and the timers know nothing of it
      vi.setSystemTime(new Date('2026-12-03T20:00:00.000Z'))
      return { onLock, unmount }
    }

    const moved = start()
    act(() => void document.dispatchEvent(new Event('mousemove')))
    expect(moved.onLock).toHaveBeenCalledTimes(1)
    moved.unmount()

    const untouched = start()
    act(() => void vi.advanceTimersByTime(1000))
    expect(untouched.onLock).toHaveBeenCalledTimes(1)
  })

  it('locks before the page is left when its time was up but the timers slept', () => {
    const onLock = vi.fn()
    renderHook(() => useInactivityTimer({ enabled: true, lockTimeoutMs: 300_000, onLock }))
    window.dispatchEvent(new Event('pagehide'))
    expect(onLock).not.toHaveBeenCalled()

    // The clock moved on without the timers, as when a computer sleeps
    vi.setSystemTime(new Date('2026-12-03T13:00:00.000Z'))
    window.dispatchEvent(new Event('pagehide'))
    expect(onLock).toHaveBeenCalledTimes(1)
  })
})
