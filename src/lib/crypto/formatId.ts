import { utf8ToBytes } from './encoding'
import type { VaultDocument } from './types'

/**
 * Permanent cryptographic format identifier for Kagero.
 * WARNING: Never derive this from package name or product display name,
 * and NEVER change this value — doing so makes all existing encrypted data undecryptable.
 */
export const FORMAT_ID = 'kagero-v1' as const

export function buildSlotAad(
  vaultId: string,
  slotType: 'password' | 'recovery',
  schemaVersion: number
): Uint8Array<ArrayBuffer> {
  return utf8ToBytes(
    `${FORMAT_ID}/vault-slot:${JSON.stringify([vaultId, slotType, schemaVersion])}`
  )
}

/** Everything in vault.json but the seal itself, in a fixed order */
export function buildVaultSealAad(vault: VaultDocument): Uint8Array<ArrayBuffer> {
  const { password, recovery } = vault.slots
  return utf8ToBytes(
    `${FORMAT_ID}/vault-seal:${JSON.stringify([
      vault.schema_version,
      vault.vault_id,
      vault.version,
      vault.created_at,
      vault.updated_at,
      [
        password.kdf,
        password.memory_kib,
        password.iterations,
        password.parallelism,
        password.salt,
        password.iv,
        password.wrapped_key,
        password.updated_at ?? null
      ],
      [
        recovery.kdf,
        recovery.salt,
        recovery.iv,
        recovery.wrapped_key,
        recovery.created_at,
        recovery.updated_at ?? null
      ]
    ])}`
  )
}

export function buildNoteKeyAad(vaultId: string, noteId: string): Uint8Array<ArrayBuffer> {
  return utf8ToBytes(`${FORMAT_ID}/note-key:${JSON.stringify([vaultId, noteId])}`)
}

export function buildNotePayloadAad(
  vaultId: string,
  noteId: string,
  createdAt: string,
  updatedAt: string,
  deletedAt: string | null
): Uint8Array<ArrayBuffer> {
  return utf8ToBytes(
    `${FORMAT_ID}/note-payload:${JSON.stringify([vaultId, noteId, createdAt, updatedAt, deletedAt])}`
  )
}

export function buildRecoveryHkdfInfo(): Uint8Array<ArrayBuffer> {
  return utf8ToBytes(`${FORMAT_ID}/recovery`)
}
