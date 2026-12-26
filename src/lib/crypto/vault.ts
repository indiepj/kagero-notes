import {
  base64ToBytes,
  bytesToBase64,
  bytesToUtf8,
  randomBytes,
  utf8ToBytes,
  wipeBytes
} from './encoding'
import { buildNoteKeyAad, buildNotePayloadAad, buildSlotAad, buildVaultSealAad } from './formatId'
import { derivePasswordKek, deriveRecoveryKek } from './kdf'
import { generateRecoveryKey, parseRecoveryKey } from './recoveryKey'
import {
  type Argon2idParams,
  CryptoError,
  DEFAULT_ARGON2ID_PARAMS,
  type EncryptedNoteDocument,
  NOTE_SCHEMA_VERSION,
  type NotePayload,
  type PasswordKeySlot,
  type RecoveryKeySlot,
  VAULT_SCHEMA_VERSION,
  type VaultDocument
} from './types'

const SALT_LENGTH = 16
const IV_LENGTH = 12

async function generateAesKey(usages: KeyUsage[]): Promise<CryptoKey> {
  return await globalThis.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, usages)
}

async function wrapAesKey(
  keyToWrap: CryptoKey,
  wrappingKey: CryptoKey,
  aad: Uint8Array<ArrayBuffer>
): Promise<{ iv: string; ciphertext: string }> {
  const iv = randomBytes(IV_LENGTH)
  const wrapped = await globalThis.crypto.subtle.wrapKey('raw', keyToWrap, wrappingKey, {
    name: 'AES-GCM',
    iv,
    additionalData: aad
  })

  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(wrapped)
  }
}

async function unwrapAesKey(
  wrappedB64: string,
  ivB64: string,
  unwrappingKey: CryptoKey,
  aad: Uint8Array<ArrayBuffer>,
  usages: KeyUsage[],
  extractable: boolean
): Promise<CryptoKey> {
  const iv = base64ToBytes(ivB64)
  const wrapped = base64ToBytes(wrappedB64)

  try {
    return await globalThis.crypto.subtle.unwrapKey(
      'raw',
      wrapped,
      unwrappingKey,
      {
        name: 'AES-GCM',
        iv,
        additionalData: aad
      },
      { name: 'AES-GCM', length: 256 },
      extractable,
      usages
    )
  } catch (err) {
    throw new CryptoError('DECRYPTION_FAILED', 'Failed to unwrap key', { cause: err })
  }
}

async function buildPasswordSlot(
  vaultId: string,
  vaultKey: CryptoKey,
  password: string,
  params: Argon2idParams,
  now: string
): Promise<PasswordKeySlot> {
  const salt = randomBytes(SALT_LENGTH)
  const kek = await derivePasswordKek(password, salt, params)
  const aad = buildSlotAad(vaultId, 'password', VAULT_SCHEMA_VERSION)
  const wrapped = await wrapAesKey(vaultKey, kek, aad)

  return {
    kdf: 'argon2id',
    memory_kib: params.memoryKib,
    iterations: params.iterations,
    parallelism: params.parallelism,
    salt: bytesToBase64(salt),
    iv: wrapped.iv,
    wrapped_key: wrapped.ciphertext,
    updated_at: now
  }
}

async function buildRecoverySlot(
  vaultId: string,
  vaultKey: CryptoKey,
  rawRecoveryKey: Uint8Array<ArrayBuffer>,
  now: string
): Promise<RecoveryKeySlot> {
  const salt = randomBytes(SALT_LENGTH)
  const kek = await deriveRecoveryKek(rawRecoveryKey, salt)
  const aad = buildSlotAad(vaultId, 'recovery', VAULT_SCHEMA_VERSION)
  const wrapped = await wrapAesKey(vaultKey, kek, aad)

  return {
    kdf: 'hkdf-sha256',
    salt: bytesToBase64(salt),
    iv: wrapped.iv,
    wrapped_key: wrapped.ciphertext,
    created_at: now,
    updated_at: now
  }
}

export interface CreatedVault {
  vault: VaultDocument
  vaultKey: CryptoKey
  recoveryKey: string
}

export async function importNonExtractableVaultKey(extractableKey: CryptoKey): Promise<CryptoKey> {
  const raw = new Uint8Array(await globalThis.crypto.subtle.exportKey('raw', extractableKey))
  try {
    return await globalThis.crypto.subtle.importKey(
      'raw',
      raw,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt', 'wrapKey', 'unwrapKey']
    )
  } finally {
    wipeBytes(raw)
  }
}

/**
 * Seals vault.json with the Vault Key. Every change to the file ends with this: a device takes a
 * file from Google Drive only if its seal is right, so nobody without the key can swap the slots
 * for ones that open nothing.
 */
export async function sealVault(vault: VaultDocument, vaultKey: CryptoKey): Promise<VaultDocument> {
  const iv = randomBytes(IV_LENGTH)
  const tag = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: buildVaultSealAad(vault) },
    vaultKey,
    new Uint8Array(0)
  )
  return { ...vault, seal: { iv: bytesToBase64(iv), tag: bytesToBase64(tag) } }
}

export async function checkVaultSeal(
  vault: VaultDocument,
  vaultKey: CryptoKey
): Promise<'valid' | 'invalid' | 'missing'> {
  if (!vault.seal) return 'missing'
  try {
    await globalThis.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: base64ToBytes(vault.seal.iv),
        additionalData: buildVaultSealAad(vault)
      },
      vaultKey,
      base64ToBytes(vault.seal.tag)
    )
    return 'valid'
  } catch {
    return 'invalid'
  }
}

/**
 * Create a brand new zero-knowledge Vault with both a Password slot (Argon2id)
 * and a Recovery Key slot (256-bit CSPRNG + HKDF-SHA256).
 */
export async function createVault(
  masterPassword: string,
  kdfParams: Argon2idParams = DEFAULT_ARGON2ID_PARAMS,
  options?: { extractable?: boolean }
): Promise<CreatedVault> {
  const vaultId = globalThis.crypto.randomUUID()
  const now = new Date().toISOString()

  const rawVaultKey = await generateAesKey(['encrypt', 'decrypt', 'wrapKey', 'unwrapKey'])
  const { formatted: recoveryKey, rawBytes } = await generateRecoveryKey()

  try {
    const [passwordSlot, recoverySlot] = await Promise.all([
      buildPasswordSlot(vaultId, rawVaultKey, masterPassword, kdfParams, now),
      buildRecoverySlot(vaultId, rawVaultKey, rawBytes, now)
    ])

    const vaultKey = options?.extractable
      ? rawVaultKey
      : await importNonExtractableVaultKey(rawVaultKey)

    const vault = await sealVault(
      {
        schema_version: VAULT_SCHEMA_VERSION,
        vault_id: vaultId,
        version: 1,
        created_at: now,
        updated_at: now,
        slots: {
          password: passwordSlot,
          recovery: recoverySlot
        }
      },
      rawVaultKey
    )

    return { vault, vaultKey, recoveryKey }
  } finally {
    wipeBytes(rawBytes)
  }
}

/**
 * Unlock a VaultDocument using the Master Password.
 */
export async function unlockVaultWithPassword(
  vault: VaultDocument,
  masterPassword: string,
  options?: { extractable?: boolean }
): Promise<CryptoKey> {
  if (vault.schema_version !== VAULT_SCHEMA_VERSION) {
    throw new CryptoError(
      'UNSUPPORTED_SCHEMA',
      `Unsupported vault schema_version: ${String(vault.schema_version)}`
    )
  }

  const slot = vault.slots.password
  const salt = base64ToBytes(slot.salt)
  const kek = await derivePasswordKek(masterPassword, salt, {
    memoryKib: slot.memory_kib,
    iterations: slot.iterations,
    parallelism: slot.parallelism
  })

  const aad = buildSlotAad(vault.vault_id, 'password', vault.schema_version)
  return await unwrapAesKey(
    slot.wrapped_key,
    slot.iv,
    kek,
    aad,
    ['encrypt', 'decrypt', 'wrapKey', 'unwrapKey'],
    Boolean(options?.extractable)
  )
}

/**
 * Unlock a VaultDocument using the Emergency Recovery Key.
 */
export async function unlockVaultWithRecoveryKey(
  vault: VaultDocument,
  recoveryKeyInput: string,
  options?: { extractable?: boolean }
): Promise<CryptoKey> {
  if (vault.schema_version !== VAULT_SCHEMA_VERSION) {
    throw new CryptoError(
      'UNSUPPORTED_SCHEMA',
      `Unsupported vault schema_version: ${String(vault.schema_version)}`
    )
  }

  const rawRecoveryKey = await parseRecoveryKey(recoveryKeyInput)
  try {
    const slot = vault.slots.recovery
    const salt = base64ToBytes(slot.salt)
    const kek = await deriveRecoveryKek(rawRecoveryKey, salt)
    const aad = buildSlotAad(vault.vault_id, 'recovery', vault.schema_version)

    return await unwrapAesKey(
      slot.wrapped_key,
      slot.iv,
      kek,
      aad,
      ['encrypt', 'decrypt', 'wrapKey', 'unwrapKey'],
      Boolean(options?.extractable)
    )
  } finally {
    wipeBytes(rawRecoveryKey)
  }
}

/**
 * Safety-net dry-run: verify that a user's stored recovery key can actually unwrap the Vault Key
 * without mutating any state.
 */
export async function verifyRecoveryKeyAgainstVault(
  vault: VaultDocument,
  recoveryKeyInput: string
): Promise<boolean> {
  try {
    await unlockVaultWithRecoveryKey(vault, recoveryKeyInput)
    return true
  } catch {
    return false
  }
}

/**
 * Change the Master Password by re-wrapping ONLY slots.password with the existing Vault Key.
 * No notes need to be re-encrypted.
 */
export async function changeMasterPassword(
  vault: VaultDocument,
  vaultKey: CryptoKey,
  newPassword: string,
  kdfParams: Argon2idParams = DEFAULT_ARGON2ID_PARAMS
): Promise<VaultDocument> {
  const now = new Date().toISOString()
  const newPasswordSlot = await buildPasswordSlot(
    vault.vault_id,
    vaultKey,
    newPassword,
    kdfParams,
    now
  )

  return await sealVault(
    {
      ...vault,
      version: vault.version + 1,
      updated_at: now,
      slots: {
        ...vault.slots,
        password: newPasswordSlot
      }
    },
    vaultKey
  )
}

/**
 * Rotate the Emergency Recovery Key by re-wrapping ONLY slots.recovery.
 * The old recovery key will no longer work against future vault.json versions,
 * but remains valid for historical encrypted backups or Drive revisions because
 * the underlying Vault Key itself is not rotated.
 */
export async function rotateRecoveryKey(
  vault: VaultDocument,
  vaultKey: CryptoKey
): Promise<{ vault: VaultDocument; recoveryKey: string }> {
  const now = new Date().toISOString()
  const { formatted: recoveryKey, rawBytes } = await generateRecoveryKey()

  try {
    const newRecoverySlot = await buildRecoverySlot(vault.vault_id, vaultKey, rawBytes, now)
    return {
      vault: await sealVault(
        {
          ...vault,
          version: vault.version + 1,
          updated_at: now,
          slots: {
            ...vault.slots,
            recovery: newRecoverySlot
          }
        },
        vaultKey
      ),
      recoveryKey
    }
  } finally {
    wipeBytes(rawBytes)
  }
}

/**
 * Encrypt a NotePayload with a fresh per-note AES-256-GCM Note Key wrapped by Vault Key,
 * binding both layers with AAD (vault_id + note_id).
 */
export async function encryptNote(
  vaultId: string,
  vaultKey: CryptoKey,
  noteId: string,
  payload: NotePayload,
  meta?: { created_at?: string; updated_at?: string; deleted_at?: string | null }
): Promise<EncryptedNoteDocument> {
  const now = new Date().toISOString()
  const createdAt = meta?.created_at ?? now
  const updatedAt = meta?.updated_at ?? now
  const deletedAt = meta?.deleted_at ?? null
  const noteKey = await generateAesKey(['encrypt', 'decrypt'])

  const wrappedNoteKey = await wrapAesKey(noteKey, vaultKey, buildNoteKeyAad(vaultId, noteId))

  const payloadIv = randomBytes(IV_LENGTH)
  const plaintextBytes = utf8ToBytes(JSON.stringify(payload))
  const encryptedPayload = await globalThis.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: payloadIv,
      additionalData: buildNotePayloadAad(vaultId, noteId, createdAt, updatedAt, deletedAt)
    },
    noteKey,
    plaintextBytes
  )
  wipeBytes(plaintextBytes)

  return {
    schema_version: NOTE_SCHEMA_VERSION,
    vault_id: vaultId,
    id: noteId,
    created_at: createdAt,
    updated_at: updatedAt,
    deleted_at: deletedAt,
    wrapped_note_key: wrappedNoteKey,
    payload: {
      iv: bytesToBase64(payloadIv),
      ciphertext: bytesToBase64(encryptedPayload)
    }
  }
}

/**
 * Decrypt an EncryptedNoteDocument using the unlocked Vault Key.
 * Automatically verifies AAD binding (vault_id + note_id).
 */
export async function decryptNote(
  vaultKey: CryptoKey,
  doc: EncryptedNoteDocument
): Promise<NotePayload> {
  if (doc.schema_version !== NOTE_SCHEMA_VERSION) {
    throw new CryptoError(
      'UNSUPPORTED_SCHEMA',
      `Unsupported note schema_version: ${String(doc.schema_version)}`
    )
  }

  const noteKey = await unwrapAesKey(
    doc.wrapped_note_key.ciphertext,
    doc.wrapped_note_key.iv,
    vaultKey,
    buildNoteKeyAad(doc.vault_id, doc.id),
    ['decrypt'],
    false
  )

  const payloadIv = base64ToBytes(doc.payload.iv)
  const payloadCipher = base64ToBytes(doc.payload.ciphertext)
  const payloadAad = buildNotePayloadAad(
    doc.vault_id,
    doc.id,
    doc.created_at,
    doc.updated_at,
    doc.deleted_at
  )

  let decryptedBuffer: ArrayBuffer
  try {
    decryptedBuffer = await globalThis.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: payloadIv,
        additionalData: payloadAad
      },
      noteKey,
      payloadCipher
    )
  } catch (err) {
    throw new CryptoError('DECRYPTION_FAILED', `Failed to decrypt note ${doc.id}`, { cause: err })
  }

  const decryptedBytes = new Uint8Array(decryptedBuffer)
  try {
    const parsed = JSON.parse(bytesToUtf8(decryptedBytes)) as unknown
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof (parsed as NotePayload).title !== 'string' ||
      typeof (parsed as NotePayload).content !== 'string'
    ) {
      throw new CryptoError('INVALID_FORMAT', 'Decrypted note payload has invalid structure')
    }
    return parsed as NotePayload
  } catch (err) {
    if (err instanceof CryptoError) throw err
    throw new CryptoError('INVALID_FORMAT', 'Decrypted note payload is not valid JSON', {
      cause: err
    })
  } finally {
    wipeBytes(decryptedBytes)
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

export function validateVaultDocument(input: unknown): input is VaultDocument {
  if (typeof input !== 'object' || input === null) return false
  const v = input as Record<string, unknown>
  if (v.schema_version !== VAULT_SCHEMA_VERSION) return false
  if (!isNonEmptyString(v.vault_id)) return false
  if (typeof v.version !== 'number' || !Number.isSafeInteger(v.version) || v.version < 1)
    return false
  if (!isNonEmptyString(v.created_at) || !isNonEmptyString(v.updated_at)) return false

  if (typeof v.slots !== 'object' || v.slots === null) return false
  const slots = v.slots as Record<string, unknown>
  const pw = slots.password as Record<string, unknown> | undefined
  const rec = slots.recovery as Record<string, unknown> | undefined
  if (!pw || !rec) return false

  const pwValid =
    pw.kdf === 'argon2id' &&
    typeof pw.memory_kib === 'number' &&
    Number.isInteger(pw.memory_kib) &&
    pw.memory_kib >= 1024 &&
    pw.memory_kib <= 524288 && // Max 512 MiB to prevent OOM DoS from untrusted backups
    typeof pw.iterations === 'number' &&
    Number.isInteger(pw.iterations) &&
    pw.iterations >= 1 &&
    pw.iterations <= 20 &&
    typeof pw.parallelism === 'number' &&
    Number.isInteger(pw.parallelism) &&
    pw.parallelism >= 1 &&
    pw.parallelism <= 8 &&
    isNonEmptyString(pw.salt) &&
    isNonEmptyString(pw.iv) &&
    isNonEmptyString(pw.wrapped_key)

  const recValid =
    rec.kdf === 'hkdf-sha256' &&
    isNonEmptyString(rec.salt) &&
    isNonEmptyString(rec.iv) &&
    isNonEmptyString(rec.wrapped_key) &&
    isNonEmptyString(rec.created_at)

  const seal = v.seal as Record<string, unknown> | undefined
  const sealValid =
    seal === undefined ||
    (typeof seal === 'object' &&
      seal !== null &&
      isNonEmptyString(seal.iv) &&
      isNonEmptyString(seal.tag))

  return pwValid && recValid && sealValid
}

const ISO_TIMESTAMP_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

function isValidIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_TIMESTAMP_REGEX.test(value)) return false
  const parsed = new Date(value)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString() === value
}

export function validateEncryptedNoteDocument(input: unknown): input is EncryptedNoteDocument {
  if (typeof input !== 'object' || input === null) return false
  const n = input as Record<string, unknown>
  if (n.schema_version !== NOTE_SCHEMA_VERSION) return false
  if (!isNonEmptyString(n.vault_id) || !isNonEmptyString(n.id)) return false
  if (!isValidIsoTimestamp(n.created_at) || !isValidIsoTimestamp(n.updated_at)) return false
  if (n.deleted_at !== null && !isValidIsoTimestamp(n.deleted_at)) return false

  const wnk = n.wrapped_note_key as Record<string, unknown> | undefined
  const payload = n.payload as Record<string, unknown> | undefined
  if (!wnk || !payload) return false

  return (
    isNonEmptyString(wnk.iv) &&
    isNonEmptyString(wnk.ciphertext) &&
    isNonEmptyString(payload.iv) &&
    isNonEmptyString(payload.ciphertext)
  )
}
