import { argon2id } from 'hash-wasm'
import type { Argon2WorkerRequest, Argon2WorkerResponse } from './argon2.worker'
import { wipeBytes } from './encoding'
import { buildRecoveryHkdfInfo } from './formatId'
import type { Argon2idParams } from './types'

const RECOVERY_HKDF_INFO = buildRecoveryHkdfInfo()

let sharedWorker: Worker | null = null
let requestCounter = 0

function canUseWebWorker(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof import.meta !== 'undefined' &&
    !(import.meta as { env?: { VITEST?: boolean } }).env?.VITEST
  )
}

async function runArgon2InWorker(
  password: string,
  salt: Uint8Array,
  params: Argon2idParams
): Promise<Uint8Array<ArrayBuffer>> {
  if (!sharedWorker) {
    sharedWorker = new Worker(new URL('./argon2.worker.ts', import.meta.url), {
      type: 'module'
    })
  }

  const worker = sharedWorker
  const id = ++requestCounter

  return new Promise<Uint8Array<ArrayBuffer>>((resolve, reject) => {
    const handleMessage = (event: MessageEvent<Argon2WorkerResponse>) => {
      if (event.data.id !== id) return
      cleanup()
      if (event.data.error || !event.data.derivedKey) {
        reject(new Error(event.data.error || 'Argon2id worker returned empty result'))
        return
      }
      const ownedBuffer = new ArrayBuffer(event.data.derivedKey.byteLength)
      const owned = new Uint8Array(ownedBuffer)
      owned.set(event.data.derivedKey)
      event.data.derivedKey.fill(0)
      resolve(owned)
    }

    const handleError = (err: ErrorEvent) => {
      cleanup()
      // Reset worker instance on crash so future attempts recover cleanly
      sharedWorker?.terminate()
      sharedWorker = null
      reject(new Error(err.message || 'Argon2id worker error'))
    }

    const cleanup = () => {
      worker.removeEventListener('message', handleMessage)
      worker.removeEventListener('error', handleError)
    }

    worker.addEventListener('message', handleMessage)
    worker.addEventListener('error', handleError)

    const payload: Argon2WorkerRequest = {
      id,
      password,
      salt: new Uint8Array(salt),
      memoryKib: params.memoryKib,
      iterations: params.iterations,
      parallelism: params.parallelism
    }

    worker.postMessage(payload)
  })
}

async function runArgon2Direct(
  password: string,
  salt: Uint8Array,
  params: Argon2idParams
): Promise<Uint8Array<ArrayBuffer>> {
  const derived = await argon2id({
    password,
    salt,
    parallelism: params.parallelism,
    iterations: params.iterations,
    memorySize: params.memoryKib,
    hashLength: 32,
    outputType: 'binary'
  })

  const ownedBuffer = new ArrayBuffer(derived.byteLength)
  const owned = new Uint8Array(ownedBuffer)
  owned.set(derived)
  derived.fill(0)
  return owned
}

/**
 * Derive an AES-256-GCM Key Encryption Key (KEK) from a Master Password using Argon2id.
 * Runs in a dedicated Web Worker in browsers to avoid blocking the UI thread.
 */
export async function derivePasswordKek(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  params: Argon2idParams,
  options?: { useWorker?: boolean }
): Promise<CryptoKey> {
  const useWorker = options?.useWorker ?? canUseWebWorker()
  const rawKek = useWorker
    ? await runArgon2InWorker(password, salt, params)
    : await runArgon2Direct(password, salt, params)

  try {
    return await globalThis.crypto.subtle.importKey(
      'raw',
      rawKek,
      { name: 'AES-GCM', length: 256 },
      false,
      ['wrapKey', 'unwrapKey']
    )
  } finally {
    wipeBytes(rawKek)
  }
}

/**
 * Derive an AES-256-GCM Key Encryption Key (KEK) from a 256-bit raw Recovery Key via HKDF-SHA256.
 */
export async function deriveRecoveryKek(
  rawRecoveryKey: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>
): Promise<CryptoKey> {
  const baseKey = await globalThis.crypto.subtle.importKey('raw', rawRecoveryKey, 'HKDF', false, [
    'deriveKey'
  ])

  return await globalThis.crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt,
      info: RECOVERY_HKDF_INFO
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['wrapKey', 'unwrapKey']
  )
}

/**
 * Terminate any cached Argon2id Web Worker (e.g., on vault lock or teardown).
 */
export function terminateKdfWorker(): void {
  if (sharedWorker) {
    sharedWorker.terminate()
    sharedWorker = null
  }
}
