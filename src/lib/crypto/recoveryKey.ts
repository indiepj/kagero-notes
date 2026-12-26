import { constantTimeEqual, randomBytes, sha256, wipeBytes } from './encoding'
import { CryptoError } from './types'

const RECOVERY_PREFIX = 'KG1'
const RECOVERY_PREFIX_HEAD = RECOVERY_PREFIX.slice(0, -1)
const RECOVERY_PREFIX_VERSION = RECOVERY_PREFIX.slice(-1)
const RAW_KEY_BYTES = 32
const CHECKSUM_BYTES = 2
const TOTAL_BYTES = RAW_KEY_BYTES + CHECKSUM_BYTES // 34 bytes = 272 bits
const ENCODED_LENGTH = Math.ceil((TOTAL_BYTES * 8) / 5) // 55 Crockford Base32 chars

// Crockford Base32 alphabet (excludes I, L, O, U to avoid human transcription errors)
const CROCKFORD_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const CROCKFORD_DECODE_MAP = new Map<string, number>()
for (let i = 0; i < CROCKFORD_ALPHABET.length; i++) {
  CROCKFORD_DECODE_MAP.set(CROCKFORD_ALPHABET[i]!, i)
}

function encodeCrockfordBase32(bytes: Uint8Array): string {
  let output = ''
  let buffer = 0
  let bitsInBuffer = 0

  for (let i = 0; i < bytes.length; i++) {
    buffer = (buffer << 8) | bytes[i]!
    bitsInBuffer += 8
    while (bitsInBuffer >= 5) {
      bitsInBuffer -= 5
      output += CROCKFORD_ALPHABET[(buffer >>> bitsInBuffer) & 0x1f]!
    }
  }

  if (bitsInBuffer > 0) {
    output += CROCKFORD_ALPHABET[(buffer << (5 - bitsInBuffer)) & 0x1f]!
  }

  return output
}

function decodeCrockfordBase32(encoded: string, expectedBytes: number): Uint8Array<ArrayBuffer> {
  const outBuffer = new ArrayBuffer(expectedBytes)
  const out = new Uint8Array(outBuffer)
  let buffer = 0
  let bitsInBuffer = 0
  let byteIndex = 0

  for (let i = 0; i < encoded.length; i++) {
    const ch = encoded[i]!
    const value = CROCKFORD_DECODE_MAP.get(ch)
    if (value === undefined) {
      throw new CryptoError('INVALID_RECOVERY_KEY', `Invalid character in recovery key: "${ch}"`)
    }

    buffer = (buffer << 5) | value
    bitsInBuffer += 5

    while (bitsInBuffer >= 8 && byteIndex < expectedBytes) {
      bitsInBuffer -= 8
      out[byteIndex++] = (buffer >>> bitsInBuffer) & 0xff
    }
  }

  if (byteIndex !== expectedBytes) {
    throw new CryptoError('INVALID_RECOVERY_KEY', 'Recovery key length is invalid')
  }

  // Enforce canonical zero padding bits
  if (bitsInBuffer > 0) {
    const remainingMask = (1 << bitsInBuffer) - 1
    if ((buffer & remainingMask) !== 0) {
      throw new CryptoError('INVALID_RECOVERY_KEY', 'Recovery key has non-zero padding bits')
    }
  }

  return out
}

function formatGrouped(prefix: string, body: string): string {
  const groups: string[] = [prefix]
  for (let i = 0; i < body.length; i += 4) {
    groups.push(body.slice(i, i + 4))
  }
  return groups.join('-')
}

function normalizeInput(input: string): string {
  // Remove whitespace and hyphens, uppercase
  let cleaned = input.replace(/[\s-]+/g, '').toUpperCase()

  // Handle explicit version prefix (3-char prefix + 55-char body = 58 chars)
  // Checking length prevents a 1-in-1024 collision where a prefix-less 55-char key starts with RECOVERY_PREFIX_HEAD.
  if (cleaned.length === ENCODED_LENGTH + RECOVERY_PREFIX.length) {
    const head = cleaned.slice(0, RECOVERY_PREFIX_HEAD.length)
    const versionChar = cleaned
      .slice(RECOVERY_PREFIX_HEAD.length, RECOVERY_PREFIX.length)
      .replace(/[IL]/g, '1')
      .replace(/O/g, '0')
    if (head === RECOVERY_PREFIX_HEAD && versionChar === RECOVERY_PREFIX_VERSION) {
      cleaned = cleaned.slice(RECOVERY_PREFIX.length)
    } else {
      throw new CryptoError('UNSUPPORTED_SCHEMA', 'Unsupported recovery key version prefix')
    }
  } else if (cleaned.startsWith(RECOVERY_PREFIX_HEAD) && cleaned.length > ENCODED_LENGTH) {
    throw new CryptoError('UNSUPPORTED_SCHEMA', 'Unsupported recovery key version prefix')
  }

  // Apply Crockford visual-alias normalization: I/L -> 1, O -> 0
  cleaned = cleaned.replace(/[IL]/g, '1').replace(/O/g, '0')
  return cleaned
}

interface GeneratedRecoveryKey {
  formatted: string
  rawBytes: Uint8Array<ArrayBuffer>
}

/**
 * Generate a 256-bit cryptographically random recovery key with a 16-bit SHA-256 checksum,
 * encoded in Crockford Base32 with the KG1- prefix.
 */
export async function generateRecoveryKey(): Promise<GeneratedRecoveryKey> {
  const rawBytes = randomBytes(RAW_KEY_BYTES)
  const digest = await sha256(rawBytes)

  const combined = new Uint8Array(TOTAL_BYTES)
  combined.set(rawBytes, 0)
  combined.set(digest.subarray(0, CHECKSUM_BYTES), RAW_KEY_BYTES)

  const encoded = encodeCrockfordBase32(combined)
  wipeBytes(combined)

  return {
    formatted: formatGrouped(RECOVERY_PREFIX, encoded),
    rawBytes
  }
}

/**
 * Parse, normalize, and checksum-verify a user-supplied recovery key string.
 * Returns the 32-byte raw recovery key material.
 */
export async function parseRecoveryKey(input: string): Promise<Uint8Array<ArrayBuffer>> {
  const normalized = normalizeInput(input)

  if (normalized.length !== ENCODED_LENGTH) {
    throw new CryptoError(
      'INVALID_RECOVERY_KEY',
      `Recovery key must contain ${ENCODED_LENGTH} base32 characters (got ${normalized.length})`
    )
  }

  const combined = decodeCrockfordBase32(normalized, TOTAL_BYTES)
  const rawBuffer = new ArrayBuffer(RAW_KEY_BYTES)
  const rawBytes = new Uint8Array(rawBuffer)
  rawBytes.set(combined.subarray(0, RAW_KEY_BYTES))
  const expectedChecksum = combined.slice(RAW_KEY_BYTES, TOTAL_BYTES)
  wipeBytes(combined)

  const actualDigest = await sha256(rawBytes)
  const actualChecksum = actualDigest.subarray(0, CHECKSUM_BYTES)

  if (!constantTimeEqual(expectedChecksum, actualChecksum)) {
    wipeBytes(rawBytes)
    throw new CryptoError(
      'CHECKSUM_MISMATCH',
      'Recovery key checksum failed. Please check for typos.'
    )
  }

  return rawBytes
}

/**
 * Quick non-throwing validation of recovery key format + checksum.
 */
export async function isValidRecoveryKey(input: string): Promise<boolean> {
  try {
    const raw = await parseRecoveryKey(input)
    wipeBytes(raw)
    return true
  } catch {
    return false
  }
}
