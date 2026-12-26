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
