export const VAULT_SCHEMA_VERSION = 1 as const
export const NOTE_SCHEMA_VERSION = 1 as const

export interface Argon2idParams {
  memoryKib: number
  iterations: number
  parallelism: number
}

/**
 * Industry-standard Argon2id parameters (64 MiB, 3 iterations, 1 lane).
 * Safe on iOS PWA memory limits while strongly resistant to GPU cracking.
 */
export const DEFAULT_ARGON2ID_PARAMS: Argon2idParams = {
  memoryKib: 65536,
  iterations: 3,
  parallelism: 1
}

export interface PasswordKeySlot {
  kdf: 'argon2id'
  memory_kib: number
  iterations: number
  parallelism: number
  salt: string
  iv: string
  wrapped_key: string
  updated_at?: string
}

export interface RecoveryKeySlot {
  kdf: 'hkdf-sha256'
  salt: string
  iv: string
  wrapped_key: string
  created_at: string
  updated_at?: string
}

export interface VaultDocument {
  schema_version: typeof VAULT_SCHEMA_VERSION
  vault_id: string
  version: number
  created_at: string
  updated_at: string
  slots: {
    password: PasswordKeySlot
    recovery: RecoveryKeySlot
  }
  /** Proof that whoever wrote this file had the Vault Key. Missing on files from before it existed */
  seal?: VaultSeal
}

/** The tag AES-GCM gives for an empty text with the rest of the file as its AAD */
export interface VaultSeal {
  iv: string
  tag: string
}

export interface EncryptedBlob {
  iv: string
  ciphertext: string
}

export interface EncryptedNoteDocument {
  schema_version: typeof NOTE_SCHEMA_VERSION
  vault_id: string
  id: string
  created_at: string
  updated_at: string
  deleted_at: string | null
  wrapped_note_key: EncryptedBlob
  payload: EncryptedBlob
}

export interface NotePayload {
  title: string
  content: string
  pinned?: boolean
  /** Position in the list, highest first. See src/lib/noteOrder.ts */
  order?: number
}

type CryptoErrorCode =
  | 'INVALID_RECOVERY_KEY'
  | 'CHECKSUM_MISMATCH'
  | 'DECRYPTION_FAILED'
  | 'INVALID_FORMAT'
  | 'UNSUPPORTED_SCHEMA'

export class CryptoError extends Error {
  readonly code: CryptoErrorCode

  constructor(code: CryptoErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'CryptoError'
    this.code = code
  }
}
