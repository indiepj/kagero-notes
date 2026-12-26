import { argon2id } from 'hash-wasm'

export interface Argon2WorkerRequest {
  id: number
  password: string
  salt: Uint8Array
  memoryKib: number
  iterations: number
  parallelism: number
}

export interface Argon2WorkerResponse {
  id: number
  derivedKey?: Uint8Array
  error?: string
}

self.onmessage = async (event: MessageEvent<Argon2WorkerRequest>) => {
  const { id, password, salt, memoryKib, iterations, parallelism } = event.data

  try {
    const derived = await argon2id({
      password,
      salt,
      parallelism,
      iterations,
      memorySize: memoryKib,
      hashLength: 32,
      outputType: 'binary'
    })

    // Copy into an owned ArrayBuffer so we can transfer zero-copy to the main thread
    const transferable = new Uint8Array(derived.byteLength)
    transferable.set(derived)
    derived.fill(0)

    const response: Argon2WorkerResponse = { id, derivedKey: transferable }
    ;(self as unknown as Worker).postMessage(response, [transferable.buffer])
  } catch (err) {
    const response: Argon2WorkerResponse = {
      id,
      error: err instanceof Error ? err.message : 'Argon2id key derivation failed'
    }
    ;(self as unknown as Worker).postMessage(response)
  }
}
