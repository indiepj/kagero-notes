import { useEffect, useRef } from 'react'

interface ModalHistoryState {
  kageroModal?: string
  kageroDepth?: number
}

function depthOf(state: unknown): number {
  const depth = (state as ModalHistoryState | null)?.kageroDepth
  return typeof depth === 'number' ? depth : 0
}

// Shared by every modal. History navigation is asynchronous, so we track:
// - currentDepth: the modal depth history will be at once scheduled navigations land
// - scheduledSteps: back steps requested by closing modals, issued together in one
//   history.go(-n) on the next task (a confirm sheet and the editor under it can
//   close one right after the other)
// - pendingPops: popstate events still expected from history.go() calls we made,
//   so they are not mistaken for the user pressing back
// A modal opening while navigation is in flight waits for it before pushing.
let currentDepth: number | null = null
let scheduledSteps = 0
let pendingPops = 0
let flushTimer: number | undefined
let lastPopWasProgrammatic = false
const waitingPushes = new Set<() => void>()
let trackerInstalled = false

function isNavigating(): boolean {
  return pendingPops > 0 || scheduledSteps > 0
}

function logicalDepth(): number {
  return currentDepth ?? depthOf(window.history.state)
}

function runWaitingPushes(): void {
  for (const push of [...waitingPushes]) {
    waitingPushes.delete(push)
    push()
  }
}

function installTracker(): void {
  if (trackerInstalled) return
  trackerInstalled = true
  // Registered before any modal's listener, so it runs first on every popstate
  window.addEventListener('popstate', (e) => {
    if (pendingPops > 0) {
      pendingPops -= 1
      lastPopWasProgrammatic = true
    } else {
      lastPopWasProgrammatic = false
      currentDepth = depthOf(e.state)
    }
    if (!isNavigating()) runWaitingPushes()
  })
}

function scheduleBack(steps: number): void {
  scheduledSteps += steps
  if (flushTimer !== undefined) return
  flushTimer = window.setTimeout(() => {
    flushTimer = undefined
    const n = scheduledSteps
    scheduledSteps = 0
    if (n > 0) {
      pendingPops += 1
      window.history.go(-n)
    } else if (!isNavigating()) {
      runWaitingPushes()
    }
  }, 0)
}

/**
 * Pushes a lightweight history entry when a modal opens so mobile swipe-back
 * or browser back closes the modal instead of exiting the PWA.
 *
 * Modals can nest (e.g. the password generator over the note editor): each one
 * keeps its own entry, and a back navigation closes only the topmost modal.
 */
export function useModalBackHandler(active: boolean, modalId: string, onBack: () => void): void {
  const onBackRef = useRef(onBack)
  onBackRef.current = onBack

  useEffect(() => {
    if (!active || typeof window === 'undefined') return
    installTracker()

    let ownState: Required<ModalHistoryState> | null = null

    const handlePopState = (e: PopStateEvent) => {
      if (lastPopWasProgrammatic || !ownState) return
      // Our entry is still in the stack: a modal stacked above us was popped
      if (depthOf(e.state) >= ownState.kageroDepth) return
      // Restore our entry first: if onBack keeps the modal open (e.g. the
      // discard-changes confirm is cancelled) the next back still lands here.
      // If onBack closes the modal, the cleanup below removes it again.
      window.history.pushState(ownState, '')
      currentDepth = ownState.kageroDepth
      onBackRef.current()
    }

    const pushOwnEntry = () => {
      const current = window.history.state as ModalHistoryState | null
      ownState = { ...(current ?? {}), kageroModal: modalId, kageroDepth: depthOf(current) + 1 }
      window.history.pushState(ownState, '')
      currentDepth = ownState.kageroDepth
      window.addEventListener('popstate', handlePopState)
    }

    if (isNavigating()) {
      waitingPushes.add(pushOwnEntry)
    } else {
      pushOwnEntry()
    }

    return () => {
      waitingPushes.delete(pushOwnEntry)
      if (!ownState) return
      window.removeEventListener('popstate', handlePopState)
      // Remove our entry and any left above it
      const depth = logicalDepth()
      if (depth >= ownState.kageroDepth) {
        scheduleBack(depth - ownState.kageroDepth + 1)
        currentDepth = ownState.kageroDepth - 1
      }
    }
  }, [active, modalId])
}
