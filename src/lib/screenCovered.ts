import { useEffect, useSyncExternalStore } from 'react'

const COVERED = 'kagero:covered'

/** Said when the screen is covered after a while without activity */
export const announceCovered = () => window.dispatchEvent(new Event(COVERED))

/** Whenever someone may have walked away: the screen is covered, or Kagero is no longer in front */
export function onLookedAway(away: () => void): () => void {
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') away()
  }
  window.addEventListener(COVERED, away)
  window.addEventListener('blur', away)
  document.addEventListener('visibilitychange', onVisibility)
  return () => {
    window.removeEventListener(COVERED, away)
    window.removeEventListener('blur', away)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}

const COVER_AFTER_MS = 30 * 1000
/** Writing a recovery key on paper takes a minute or two, without touching the screen */
const COVER_WHILE_COPYING_MS = 2 * 60 * 1000

let copying = 0
const listeners = new Set<() => void>()
const change = (by: number) => {
  copying += by
  for (const listener of listeners) listener()
}

/** For what is shown only to be written down by hand */
export function useCoverLater(): void {
  useEffect(() => {
    change(1)
    return () => change(-1)
  }, [])
}

export function useCoverAfterMs(): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => (copying > 0 ? COVER_WHILE_COPYING_MS : COVER_AFTER_MS)
  )
}
