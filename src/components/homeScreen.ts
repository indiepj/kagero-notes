/**
 * Home Screen (standalone) detection for iOS / iPadOS.
 *
 * Why this matters for Kagero:
 * Safari (and every iOS browser, which all run on WebKit) deletes a site's
 * script-writable storage — including IndexedDB, where the encrypted vault lives —
 * after 7 days of browser use without interacting with that site.
 * Web apps added to the Home Screen keep their own day counter, which only
 * advances on days the app itself is used, so the vault is not purged.
 * Home Screen web apps also have storage separate from Safari, so the vault
 * must be created *inside* the Home Screen app, not in a Safari tab.
 */

type NavigatorLike = Pick<Navigator, 'userAgent' | 'maxTouchPoints'> & {
  platform?: string
  standalone?: boolean
}

type WindowLike = {
  matchMedia?: (query: string) => { matches: boolean }
  navigator: NavigatorLike
}

/** iPhone / iPod / iPad, including iPadOS which reports a desktop Mac user agent. */
export function isIosDevice(nav: NavigatorLike): boolean {
  if (/iPhone|iPad|iPod/i.test(nav.userAgent)) return true
  // iPadOS 13+ "Request Desktop Website" reports a Mac UA; a Mac has no touch points.
  return /Macintosh/i.test(nav.userAgent) && (nav.maxTouchPoints ?? 0) > 1
}

/** True when launched from the Home Screen (display-mode: standalone). */
export function isStandaloneDisplay(win: WindowLike): boolean {
  if (win.navigator.standalone === true) return true
  try {
    return Boolean(win.matchMedia?.('(display-mode: standalone)').matches)
  } catch {
    return false
  }
}

/**
 * Whether local vault data must not be created here yet:
 * an iOS/iPadOS device that is running Kagero in a browser tab instead of the Home Screen app.
 */
export function requiresHomeScreenInstall(win: WindowLike | undefined): boolean {
  if (!win) return false
  return isIosDevice(win.navigator) && !isStandaloneDisplay(win)
}
