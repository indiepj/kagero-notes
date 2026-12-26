const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false })
const IV_LENGTH = 12

/**
 * Permanent cryptographic format identifier for sealed cookies.
 * Must match FORMAT_ID in src/lib/crypto/formatId.ts.
 */
export const COOKIE_FORMAT_ID = 'kagero-v1' as const

export function buildCookieAad(cookieName: string): Uint8Array<ArrayBuffer> {
  return toOwnedBytes(`${COOKIE_FORMAT_ID}/cookie:${cookieName}`)
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!)
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlToBytes(str: string): Uint8Array<ArrayBuffer> {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4)
  const binary = atob(padded)
  const buf = new ArrayBuffer(binary.length)
  const bytes = new Uint8Array(buf)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function base64ToBytes(str: string): Uint8Array<ArrayBuffer> {
  const binary = atob(str)
  const buf = new ArrayBuffer(binary.length)
  const bytes = new Uint8Array(buf)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

function toOwnedBytes(str: string): Uint8Array<ArrayBuffer> {
  const encoded = encoder.encode(str)
  const buf = new ArrayBuffer(encoded.byteLength)
  const out = new Uint8Array(buf)
  out.set(encoded)
  return out
}

async function importCookieKey(secretBase64: string): Promise<CryptoKey> {
  const raw = base64ToBytes(secretBase64.trim())
  if (raw.byteLength !== 32) {
    throw new Error('COOKIE_ENCRYPTION_KEY must decode to exactly 32 bytes')
  }
  return await crypto.subtle.importKey('raw', raw, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt'
  ])
}

/**
 * Seal a JSON-serializable payload into an AES-256-GCM authenticated cookie value
 * bound to the cookie name via AAD.
 */
export async function sealCookiePayload(
  cookieName: string,
  payload: unknown,
  secretBase64: string
): Promise<string> {
  const key = await importCookieKey(secretBase64)
  const iv = new Uint8Array(new ArrayBuffer(IV_LENGTH))
  crypto.getRandomValues(iv)

  const plaintext = toOwnedBytes(JSON.stringify(payload))
  const ciphertext = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: buildCookieAad(cookieName)
    },
    key,
    plaintext
  )

  const combined = new Uint8Array(IV_LENGTH + ciphertext.byteLength)
  combined.set(iv, 0)
  combined.set(new Uint8Array(ciphertext), IV_LENGTH)
  return bytesToBase64Url(combined)
}

/**
 * Unseal and authenticate a cookie value sealed by sealCookiePayload.
 * Returns null if missing, malformed, tampered, or bound to a different cookie name.
 */
export async function unsealCookiePayload<T>(
  cookieName: string,
  sealedValue: string | undefined,
  secretBase64: string
): Promise<T | null> {
  if (!sealedValue) return null
  try {
    const combined = base64UrlToBytes(sealedValue)
    if (combined.byteLength <= IV_LENGTH + 16) return null

    const iv = new Uint8Array(new ArrayBuffer(IV_LENGTH))
    iv.set(combined.subarray(0, IV_LENGTH))

    const ciphertext = new Uint8Array(new ArrayBuffer(combined.byteLength - IV_LENGTH))
    ciphertext.set(combined.subarray(IV_LENGTH))

    const key = await importCookieKey(secretBase64)
    const decrypted = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: buildCookieAad(cookieName)
      },
      key,
      ciphertext
    )

    return JSON.parse(decoder.decode(decrypted)) as T
  } catch {
    return null
  }
}

export function generateRandomBase64Url(byteLength = 32): string {
  const bytes = new Uint8Array(new ArrayBuffer(byteLength))
  crypto.getRandomValues(bytes)
  return bytesToBase64Url(bytes)
}

export async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', toOwnedBytes(value))
  return bytesToBase64Url(new Uint8Array(digest))
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}
