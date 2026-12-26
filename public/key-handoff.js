/*
 * Part of the service worker (see vite.config.ts). Holds the key of an open vault while its page
 * reloads: in memory only, never in storage, for one page to take once, and for ten seconds at
 * most. The key is a CryptoKey that cannot be exported. The other half is src/lib/keyHandoff.ts.
 */
const KEEP_MS = 10_000
const waiting = new Map()

self.addEventListener('message', (event) => {
  const { type, ticket, vaultId, key } = event.data ?? {}
  if (typeof ticket !== 'string') return

  if (type === 'KAGERO_KEEP_KEY') {
    // Asking the browser to wait keeps the worker, and with it the memory, alive until then
    event.waitUntil(
      new Promise((resolve) => {
        const forget = () => {
          clearTimeout(timer)
          waiting.delete(ticket)
          resolve()
        }
        const timer = setTimeout(forget, KEEP_MS)
        waiting.set(ticket, { vaultId, key, forget })
      })
    )
  }

  if (type === 'KAGERO_TAKE_KEY' || type === 'KAGERO_DROP_KEY') {
    const held = waiting.get(ticket)
    held?.forget()
    if (type === 'KAGERO_TAKE_KEY') {
      event.ports[0]?.postMessage(held ? { vaultId: held.vaultId, key: held.key } : null)
    }
  }
})
