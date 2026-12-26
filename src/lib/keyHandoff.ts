/**
 * Keeps the vault open across a reload, and across nothing else. As the page goes away the key is
 * handed to the service worker (public/key-handoff.js), which holds it in memory for ten seconds.
 * The page that comes back takes it with a ticket only its own tab has. Whatever goes wrong, the
 * vault is simply locked.
 */
const TICKET = 'kagero-reload-ticket'
const ANSWER_MS = 1000

function takeTicket(): string | null {
  try {
    const ticket = sessionStorage.getItem(TICKET)
    sessionStorage.removeItem(TICKET)
    return ticket
  } catch {
    return null
  }
}

/** Must finish while the page is being left, so nothing here waits */
export function handOverKey(vaultId: string, key: CryptoKey): void {
  try {
    const worker = navigator.serviceWorker?.controller
    if (!worker) return
    const ticket = crypto.randomUUID()
    worker.postMessage({ type: 'KAGERO_KEEP_KEY', ticket, vaultId, key })
    sessionStorage.setItem(TICKET, ticket)
  } catch {
    // No worker, no storage, or a key that cannot be passed on: the vault is locked after the reload
  }
}

function wasReloaded(): boolean {
  const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
  return entry?.type === 'reload'
}

/** The key left by this tab just before it was reloaded, if it is for this vault */
export async function takeBackKey(vaultId: string): Promise<CryptoKey | null> {
  const ticket = takeTicket()
  if (!ticket) return null
  try {
    const worker =
      navigator.serviceWorker?.controller ??
      (await navigator.serviceWorker?.getRegistration())?.active
    if (!worker) return null
    // Coming back in any other way, such as reopening a closed tab, asks for the password
    if (!wasReloaded()) {
      worker.postMessage({ type: 'KAGERO_DROP_KEY', ticket })
      return null
    }
    const held = await new Promise<{ vaultId: string; key: CryptoKey } | null>((resolve) => {
      const { port1, port2 } = new MessageChannel()
      const timer = setTimeout(() => resolve(null), ANSWER_MS)
      port1.onmessage = (event) => {
        clearTimeout(timer)
        port1.close()
        resolve(event.data)
      }
      worker.postMessage({ type: 'KAGERO_TAKE_KEY', ticket }, [port2])
    })
    return held?.vaultId === vaultId && held.key instanceof CryptoKey ? held.key : null
  } catch {
    return null
  }
}
