import { useCallback, useEffect, useRef, useState } from 'react'

interface UseInactivityTimerOptions {
  enabled: boolean
  overlayTimeoutMs?: number
  /** Infinity where there is nothing to lock */
  lockTimeoutMs?: number
  onLock: () => void
}

const DEFAULT_OVERLAY_MS = 30 * 1000 // 30 seconds
export const AUTO_LOCK_MS = 5 * 60 * 1000 // 5 minutes
const CLOCK_CHECK_MS = 1000

/**
 * Privacy & auto-lock inactivity timer.
 * Timers stand still while a computer sleeps, and waking it does not always fire
 * visibilitychange. So the wall clock decides: it is looked at every second, and before any
 * activity counts, or the first move of the mouse after a night would keep the vault open.
 */
export function useInactivityTimer({
  enabled,
  overlayTimeoutMs = DEFAULT_OVERLAY_MS,
  lockTimeoutMs = AUTO_LOCK_MS,
  onLock
}: UseInactivityTimerOptions) {
  const [showOverlay, setShowOverlay] = useState(false)
  const lastActivityRef = useRef<number>(Date.now())
  const overlayTimerRef = useRef<number | null>(null)
  const lockTimerRef = useRef<number | null>(null)
  const showOverlayRef = useRef(false)
  const onLockRef = useRef(onLock)
  const lockedRef = useRef(false)

  onLockRef.current = onLock
  showOverlayRef.current = showOverlay

  const lock = useCallback(() => {
    if (lockedRef.current) return
    lockedRef.current = true
    setShowOverlay(false)
    onLockRef.current()
  }, [])

  const clearTimers = useCallback(() => {
    if (overlayTimerRef.current !== null) {
      window.clearTimeout(overlayTimerRef.current)
      overlayTimerRef.current = null
    }
    if (lockTimerRef.current !== null) {
      window.clearTimeout(lockTimerRef.current)
      lockTimerRef.current = null
    }
  }, [])

  const scheduleTimers = useCallback(() => {
    clearTimers()
    if (!enabled) return

    const elapsed = Date.now() - lastActivityRef.current
    if (elapsed >= lockTimeoutMs) {
      lock()
      return
    }

    const remainingOverlay = Math.max(0, overlayTimeoutMs - elapsed)
    const remainingLock = Math.max(0, lockTimeoutMs - elapsed)

    if (remainingOverlay === 0) {
      setShowOverlay(true)
    } else {
      overlayTimerRef.current = window.setTimeout(() => {
        setShowOverlay(true)
      }, remainingOverlay)
    }

    // A timer set to Infinity would go off at once
    if (Number.isFinite(remainingLock)) {
      lockTimerRef.current = window.setTimeout(() => {
        lock()
      }, remainingLock)
    }
  }, [clearTimers, enabled, lock, lockTimeoutMs, overlayTimeoutMs])

  const resetActivity = useCallback(() => {
    if (!enabled) return
    lastActivityRef.current = Date.now()
    setShowOverlay(false)
    scheduleTimers()
  }, [enabled, scheduleTimers])

  const dismissOverlay = useCallback(() => {
    const elapsed = Date.now() - lastActivityRef.current
    if (elapsed >= lockTimeoutMs) {
      lock()
      return
    }
    resetActivity()
  }, [lock, lockTimeoutMs, resetActivity])

  useEffect(() => {
    if (!enabled) {
      clearTimers()
      setShowOverlay(false)
      return
    }

    lastActivityRef.current = Date.now()
    lockedRef.current = false
    scheduleTimers()

    let lastThrottle = 0
    const handleActivity = () => {
      if (showOverlayRef.current) return
      const now = Date.now()
      if (now - lastActivityRef.current >= lockTimeoutMs) {
        scheduleTimers()
        return
      }
      if (now - lastThrottle < 1000) return
      lastThrottle = now
      lastActivityRef.current = now
      scheduleTimers()
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        scheduleTimers()
      }
    }

    const clock = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= lockTimeoutMs) scheduleTimers()
    }, CLOCK_CHECK_MS)

    const events: (keyof DocumentEventMap)[] = [
      'mousedown',
      'mousemove',
      'keydown',
      'scroll',
      'touchstart',
      'click'
    ]

    for (const evt of events) {
      document.addEventListener(evt, handleActivity, { passive: true })
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    // Timers sleep with the computer. A page left past its time must lock before it can hand its
    // key to a reloaded one, so this runs first (capture)
    const handlePageHide = () => {
      if (Date.now() - lastActivityRef.current >= lockTimeoutMs) lock()
    }
    window.addEventListener('pagehide', handlePageHide, true)

    return () => {
      clearTimers()
      window.clearInterval(clock)
      for (const evt of events) {
        document.removeEventListener(evt, handleActivity)
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pagehide', handlePageHide, true)
    }
  }, [clearTimers, enabled, lock, lockTimeoutMs, scheduleTimers])

  return {
    showOverlay,
    dismissOverlay,
    resetActivity
  }
}
