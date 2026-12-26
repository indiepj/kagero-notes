import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import workerSource from '../../../public/key-handoff.js?raw'
import { handOverKey, takeBackKey } from '../keyHandoff'

type Listener = (event: { data: unknown; ports: MessagePort[]; waitUntil: () => void }) => void

/** Runs the real worker code behind a stand-in for the browser's service worker */
function startWorker() {
  let listener: Listener = () => {}
  const self = { addEventListener: (_: string, l: Listener) => (listener = l) }
  new Function('self', workerSource)(self)
  return {
    postMessage: (data: unknown, ports: MessagePort[] = []) =>
      listener({ data, ports, waitUntil: () => {} })
  }
}

let navigationType = 'reload'
let key: CryptoKey

beforeEach(async () => {
  navigationType = 'reload'
  sessionStorage.clear()
  key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt'
  ])
  const controller = startWorker()
  vi.stubGlobal('navigator', { serviceWorker: { controller } })
  vi.spyOn(performance, 'getEntriesByType').mockImplementation(
    () => [{ type: navigationType }] as unknown as PerformanceEntryList
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('key handoff', () => {
  it('gives the key back after a reload, once', async () => {
    handOverKey('vault-1', key)
    const ticket = sessionStorage.getItem('kagero-reload-ticket')!
    const back = (await takeBackKey('vault-1'))!
    expect(back.extractable).toBe(false)
    const iv = new Uint8Array(12)
    const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new Uint8Array([7]))
    const opened = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, back, sealed)
    expect(new Uint8Array(opened)).toEqual(new Uint8Array([7]))
    expect(await takeBackKey('vault-1')).toBeNull()
    // Not even to someone who kept the ticket
    sessionStorage.setItem('kagero-reload-ticket', ticket)
    expect(await takeBackKey('vault-1')).toBeNull()
  })

  it('gives nothing to a tab without the ticket', async () => {
    handOverKey('vault-1', key)
    sessionStorage.clear()
    expect(await takeBackKey('vault-1')).toBeNull()
  })

  it('gives nothing, and forgets the key, when the page came back in another way', async () => {
    handOverKey('vault-1', key)
    const ticket = sessionStorage.getItem('kagero-reload-ticket')!
    navigationType = 'navigate'
    expect(await takeBackKey('vault-1')).toBeNull()
    navigationType = 'reload'
    sessionStorage.setItem('kagero-reload-ticket', ticket)
    expect(await takeBackKey('vault-1')).toBeNull()
  })

  it('forgets the key after ten seconds', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    vi.stubGlobal('navigator', { serviceWorker: { controller: startWorker() } })
    handOverKey('vault-1', key)
    vi.advanceTimersByTime(10_000)
    vi.useRealTimers()
    expect(await takeBackKey('vault-1')).toBeNull()
  })

  it('does not open another vault with it', async () => {
    handOverKey('vault-1', key)
    expect(await takeBackKey('vault-2')).toBeNull()
  })

  it('stays quiet without a service worker', async () => {
    vi.stubGlobal('navigator', {})
    handOverKey('vault-1', key)
    expect(sessionStorage).toHaveLength(0)
    expect(await takeBackKey('vault-1')).toBeNull()
  })
})
