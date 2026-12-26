import { describe, expect, it, vi } from 'vitest'
import {
  type Argon2idParams,
  changeMasterPassword,
  createVault,
  DEFAULT_ARGON2ID_PARAMS,
  decryptNote,
  type EncryptedNoteDocument,
  encryptNote,
  NOTE_SCHEMA_VERSION,
  rotateRecoveryKey,
  unlockVaultWithPassword,
  unlockVaultWithRecoveryKey,
  validateEncryptedNoteDocument,
  validateVaultDocument,
  verifyRecoveryKeyAgainstVault
} from '../index'

// Low-memory Argon2id params for fast unit tests (production default is tested separately)
const FAST_KDF_PARAMS: Argon2idParams = {
  memoryKib: 1024,
  iterations: 1,
  parallelism: 1
}

describe('vault & note envelope encryption', () => {
  it('creates and unlocks a vault using production Argon2id parameters (64 MiB / t=3 / p=1)', async () => {
    const password = 'Correct-Horse-Battery-Staple-99!'
    const { vault, recoveryKey } = await createVault(password, DEFAULT_ARGON2ID_PARAMS)

    expect(validateVaultDocument(vault)).toBe(true)
    expect(vault.slots.password.kdf).toBe('argon2id')
    expect(vault.slots.password.memory_kib).toBe(65536)
    expect(vault.slots.password.iterations).toBe(3)
    expect(vault.slots.password.parallelism).toBe(1)

    const unlockedViaPassword = await unlockVaultWithPassword(vault, password)
    const unlockedViaRecovery = await unlockVaultWithRecoveryKey(vault, recoveryKey)

    const encrypted = await encryptNote(vault.vault_id, unlockedViaPassword, 'note-prod', {
      title: 'Production Test',
      content: '日本語と絵文字 🔐 `secret-token`'
    })

    const decrypted = await decryptNote(unlockedViaRecovery, encrypted)
    expect(decrypted.title).toBe('Production Test')
    expect(decrypted.content).toBe('日本語と絵文字 🔐 `secret-token`')
  }, 15000)

  it('rejects wrong master password and wrong recovery key', async () => {
    const { vault } = await createVault('StrongMasterPassword#1', FAST_KDF_PARAMS)
    const { recoveryKey: otherRecoveryKey } = await createVault(
      'AnotherStrongPassword#2',
      FAST_KDF_PARAMS
    )

    await expect(unlockVaultWithPassword(vault, 'WrongPassword#1')).rejects.toMatchObject({
      code: 'DECRYPTION_FAILED'
    })

    await expect(unlockVaultWithRecoveryKey(vault, otherRecoveryKey)).rejects.toMatchObject({
      code: 'DECRYPTION_FAILED'
    })

    expect(await verifyRecoveryKeyAgainstVault(vault, otherRecoveryKey)).toBe(false)
  })

  it('verifies recovery key non-destructively (dry-run)', async () => {
    const { vault, recoveryKey } = await createVault('MasterPass1234!', FAST_KDF_PARAMS)

    expect(await verifyRecoveryKeyAgainstVault(vault, recoveryKey)).toBe(true)
    expect(await verifyRecoveryKeyAgainstVault(vault, 'KG1-INVALID')).toBe(false)
  })

  it('changes master password without re-encrypting existing notes', async () => {
    const oldPassword = 'OldMasterPassword!2026'
    const newPassword = 'NewMasterPassword!2027'
    const { vault, vaultKey, recoveryKey } = await createVault(oldPassword, FAST_KDF_PARAMS, {
      extractable: true
    })

    const encryptedNote = await encryptNote(vault.vault_id, vaultKey, 'note-1', {
      title: 'SSH Key Passphrase',
      content: 'Value: `super-secret`'
    })

    const updatedVault = await changeMasterPassword(vault, vaultKey, newPassword, FAST_KDF_PARAMS)
    expect(updatedVault.version).toBe(2)
    expect(updatedVault.vault_id).toBe(vault.vault_id)

    // Old password must fail
    await expect(unlockVaultWithPassword(updatedVault, oldPassword)).rejects.toMatchObject({
      code: 'DECRYPTION_FAILED'
    })

    // New password unlocks the SAME vaultKey and decrypts existing note
    const newVaultKey = await unlockVaultWithPassword(updatedVault, newPassword)
    const decrypted = await decryptNote(newVaultKey, encryptedNote)
    expect(decrypted.title).toBe('SSH Key Passphrase')
    expect(decrypted.content).toBe('Value: `super-secret`')

    // Existing recovery key still works
    expect(await verifyRecoveryKeyAgainstVault(updatedVault, recoveryKey)).toBe(true)
  })

  it('supports forgotten password recovery via recovery key', async () => {
    const { vault, vaultKey, recoveryKey } = await createVault('ForgottenPass!99', FAST_KDF_PARAMS)
    const encryptedNote = await encryptNote(vault.vault_id, vaultKey, 'note-recovery', {
      title: 'Bank Recovery Codes',
      content: '1234-5678'
    })

    // User forgot password -> unlocks with recovery key -> sets new password
    const recoveredVaultKey = await unlockVaultWithRecoveryKey(vault, recoveryKey, {
      extractable: true
    })
    const resetVault = await changeMasterPassword(
      vault,
      recoveredVaultKey,
      'BrandNewMasterPass!88',
      FAST_KDF_PARAMS
    )

    const unlocked = await unlockVaultWithPassword(resetVault, 'BrandNewMasterPass!88')
    const decrypted = await decryptNote(unlocked, encryptedNote)
    expect(decrypted).toEqual({
      title: 'Bank Recovery Codes',
      content: '1234-5678'
    })
  })

  it('rotates recovery key and invalidates the old recovery key', async () => {
    const password = 'MasterPassForRotation!'
    const {
      vault,
      vaultKey,
      recoveryKey: oldRecoveryKey
    } = await createVault(password, FAST_KDF_PARAMS, { extractable: true })

    const { vault: rotatedVault, recoveryKey: newRecoveryKey } = await rotateRecoveryKey(
      vault,
      vaultKey
    )

    expect(rotatedVault.version).toBe(2)
    expect(newRecoveryKey).not.toBe(oldRecoveryKey)
    expect(await verifyRecoveryKeyAgainstVault(rotatedVault, oldRecoveryKey)).toBe(false)
    expect(await verifyRecoveryKeyAgainstVault(rotatedVault, newRecoveryKey)).toBe(true)

    // Password slot remains intact
    await expect(unlockVaultWithPassword(rotatedVault, password)).resolves.toBeDefined()
  })

  it('encrypts and decrypts empty, Unicode, and large (100KB) notes with unique IVs', async () => {
    const { vault, vaultKey } = await createVault('LargeNotePass!12', FAST_KDF_PARAMS)
    const largeContent = `${'あいうえお🔐ABC123\n'.repeat(5000)}`

    const doc1 = await encryptNote(vault.vault_id, vaultKey, 'note-large', {
      title: '',
      content: largeContent,
      pinned: true
    })
    const doc2 = await encryptNote(vault.vault_id, vaultKey, 'note-large', {
      title: '',
      content: largeContent,
      pinned: true
    })

    expect(validateEncryptedNoteDocument(doc1)).toBe(true)
    expect(doc1.payload.iv).not.toBe(doc2.payload.iv)
    expect(doc1.wrapped_note_key.iv).not.toBe(doc2.wrapped_note_key.iv)
    expect(doc1.payload.ciphertext).not.toBe(doc2.payload.ciphertext)

    const decrypted = await decryptNote(vaultKey, doc1)
    expect(decrypted.title).toBe('')
    expect(decrypted.content).toBe(largeContent)
    expect(decrypted.pinned).toBe(true)
  })

  describe('AAD & integrity tamper detection', () => {
    it('fails decryption if note id is swapped (prevents file-swap attack)', async () => {
      const { vault, vaultKey } = await createVault('TamperPass!1234', FAST_KDF_PARAMS)
      const doc = await encryptNote(vault.vault_id, vaultKey, 'note-A', {
        title: 'Secret A',
        content: 'Body A'
      })

      const tampered = { ...doc, id: 'note-B' }
      await expect(decryptNote(vaultKey, tampered)).rejects.toMatchObject({
        code: 'DECRYPTION_FAILED'
      })
    })

    it('fails decryption if vault_id on note is altered', async () => {
      const { vault, vaultKey } = await createVault('TamperPass!1234', FAST_KDF_PARAMS)
      const doc = await encryptNote(vault.vault_id, vaultKey, 'note-A', {
        title: 'Secret A',
        content: 'Body A'
      })

      const tampered = { ...doc, vault_id: 'other-vault-id' }
      await expect(decryptNote(vaultKey, tampered)).rejects.toMatchObject({
        code: 'DECRYPTION_FAILED'
      })
    })

    it('P0-3: fails decryption if deleted_at, updated_at, or created_at metadata is tampered', async () => {
      const { vault, vaultKey } = await createVault('MetaAadPass!12', FAST_KDF_PARAMS)
      const doc = await encryptNote(vault.vault_id, vaultKey, 'note-meta', {
        title: 'Meta Protected',
        content: 'Body'
      })

      await expect(
        decryptNote(vaultKey, { ...doc, deleted_at: '2020-01-01T00:00:00.000Z' })
      ).rejects.toMatchObject({ code: 'DECRYPTION_FAILED' })

      await expect(
        decryptNote(vaultKey, { ...doc, updated_at: '2020-01-01T00:00:00.000Z' })
      ).rejects.toMatchObject({ code: 'DECRYPTION_FAILED' })

      await expect(
        decryptNote(vaultKey, { ...doc, created_at: '2020-01-01T00:00:00.000Z' })
      ).rejects.toMatchObject({ code: 'DECRYPTION_FAILED' })
    })

    it('K-6: unifies notes to schema_version 1 with timestamp/deleted_at AAD and rejects other schema versions', async () => {
      expect(NOTE_SCHEMA_VERSION).toBe(1)

      const { vault, vaultKey } = await createVault('UnifiedV1Pass!12', FAST_KDF_PARAMS)
      const doc = await encryptNote(
        vault.vault_id,
        vaultKey,
        'note-unified-1',
        { title: 'Unified V1', content: 'Body', pinned: true },
        {
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-02T00:00:00.000Z',
          deleted_at: null
        }
      )

      expect(doc.schema_version).toBe(1)
      expect(validateEncryptedNoteDocument(doc)).toBe(true)
      expect(await decryptNote(vaultKey, doc)).toEqual({
        title: 'Unified V1',
        content: 'Body',
        pinned: true
      })

      // Any schema_version other than 1 must be rejected at validation and decryption
      const docV2 = { ...doc, schema_version: 2 } as unknown as EncryptedNoteDocument
      const docV0 = { ...doc, schema_version: 0 } as unknown as EncryptedNoteDocument
      expect(validateEncryptedNoteDocument(docV2)).toBe(false)
      expect(validateEncryptedNoteDocument(docV0)).toBe(false)
      await expect(decryptNote(vaultKey, docV2)).rejects.toMatchObject({
        code: 'UNSUPPORTED_SCHEMA'
      })
      await expect(decryptNote(vaultKey, docV0)).rejects.toMatchObject({
        code: 'UNSUPPORTED_SCHEMA'
      })
    })

    it('K-8: rejects deleted_at "null" spoofing, colon-boundary shifting in AAD, and non-ISO timestamps', async () => {
      const { vault, vaultKey } = await createVault('UnambiguousAad!1', FAST_KDF_PARAMS)
      const docNull = await encryptNote(
        vault.vault_id,
        vaultKey,
        'note-k8-null',
        { title: 'Active', content: 'Body' },
        {
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-02T10:20:30.000Z',
          deleted_at: null
        }
      )

      const spoofedNullString = { ...docNull, deleted_at: 'null' }
      expect(validateEncryptedNoteDocument(spoofedNullString)).toBe(false)
      await expect(decryptNote(vaultKey, spoofedNullString)).rejects.toMatchObject({
        code: 'DECRYPTION_FAILED'
      })

      const docDeleted = await encryptNote(
        vault.vault_id,
        vaultKey,
        'note-k8-shift',
        { title: 'Trashed', content: 'Body' },
        {
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-02T10:20:30.000Z',
          deleted_at: '2026-01-03T01:02:03.000Z'
        }
      )

      const shiftedBoundary = {
        ...docDeleted,
        updated_at: '2026-01-02T10:20',
        deleted_at: '30.000Z:2026-01-03T01:02:03.000Z'
      }
      expect(validateEncryptedNoteDocument(shiftedBoundary)).toBe(false)
      await expect(decryptNote(vaultKey, shiftedBoundary)).rejects.toMatchObject({
        code: 'DECRYPTION_FAILED'
      })

      const invalidTimestamps = [
        '2026-12-17',
        'null',
        'x:y',
        '2026-02-31T00:00:00.000Z',
        '2026-12-17T10:22:00Z'
      ]
      for (const bad of invalidTimestamps) {
        expect(validateEncryptedNoteDocument({ ...docNull, created_at: bad })).toBe(false)
      }
      expect(validateEncryptedNoteDocument({ ...docNull, updated_at: '2026-12-17' })).toBe(false)
      expect(validateEncryptedNoteDocument({ ...docNull, deleted_at: '2026-12-17' })).toBe(false)
      expect(
        validateEncryptedNoteDocument({ ...docNull, deleted_at: '2026-02-31T00:00:00.000Z' })
      ).toBe(false)
    })

    it('P2-5: unwraps note keys as non-extractable (extractable: false) during decryptNote', async () => {
      const { vault, vaultKey } = await createVault('NonExtractable!1', FAST_KDF_PARAMS)
      const doc = await encryptNote(vault.vault_id, vaultKey, 'note-non-ext', {
        title: 'Secret',
        content: 'Body'
      })

      const unwrapSpy = vi.spyOn(globalThis.crypto.subtle, 'unwrapKey')
      try {
        await decryptNote(vaultKey, doc)
        expect(unwrapSpy).toHaveBeenCalled()
        const lastCall = unwrapSpy.mock.calls.at(-1)
        // subtle.unwrapKey(format, wrappedKey, unwrappingKey, unwrapAlgo, unwrappedKeyAlgo, extractable, keyUsages)
        expect(lastCall?.[5]).toBe(false)
      } finally {
        unwrapSpy.mockRestore()
      }
    })

    it('M-2: returns non-extractable Vault Key by default on create and unlock', async () => {
      const { vault, vaultKey, recoveryKey } = await createVault(
        'NonExtractableVault!1',
        FAST_KDF_PARAMS
      )
      expect(vaultKey.extractable).toBe(false)
      await expect(globalThis.crypto.subtle.exportKey('raw', vaultKey)).rejects.toThrow()

      const pwKey = await unlockVaultWithPassword(vault, 'NonExtractableVault!1')
      expect(pwKey.extractable).toBe(false)
      await expect(globalThis.crypto.subtle.exportKey('raw', pwKey)).rejects.toThrow()

      const rkKey = await unlockVaultWithRecoveryKey(vault, recoveryKey)
      expect(rkKey.extractable).toBe(false)
      await expect(globalThis.crypto.subtle.exportKey('raw', rkKey)).rejects.toThrow()
    })

    it('fails decryption if encrypted payload is transplanted from another note', async () => {
      const { vault, vaultKey } = await createVault('TamperPass!1234', FAST_KDF_PARAMS)
      const docA = await encryptNote(vault.vault_id, vaultKey, 'note-A', {
        title: 'Secret A',
        content: 'Body A'
      })
      const docB = await encryptNote(vault.vault_id, vaultKey, 'note-B', {
        title: 'Secret B',
        content: 'Body B'
      })

      const transplanted = { ...docA, payload: docB.payload }
      await expect(decryptNote(vaultKey, transplanted)).rejects.toMatchObject({
        code: 'DECRYPTION_FAILED'
      })
    })

    it('fails unlock if vault_id is tampered in vault.json', async () => {
      const password = 'VaultAadPassword!1'
      const { vault, recoveryKey } = await createVault(password, FAST_KDF_PARAMS)
      const tamperedVault = { ...vault, vault_id: 'forged-vault-id' }

      await expect(unlockVaultWithPassword(tamperedVault, password)).rejects.toMatchObject({
        code: 'DECRYPTION_FAILED'
      })
      await expect(unlockVaultWithRecoveryKey(tamperedVault, recoveryKey)).rejects.toMatchObject({
        code: 'DECRYPTION_FAILED'
      })
    })
  })

  describe('schema validators', () => {
    it('rejects malformed vault and note documents', () => {
      expect(validateVaultDocument(null)).toBe(false)
      expect(validateVaultDocument({})).toBe(false)
      expect(validateVaultDocument({ schema_version: 2 })).toBe(false)

      expect(validateEncryptedNoteDocument(null)).toBe(false)
      expect(validateEncryptedNoteDocument({})).toBe(false)
      expect(validateEncryptedNoteDocument({ schema_version: 1, id: 'x' })).toBe(false)
    })

    it('rejects extreme Argon2id parameters to prevent OOM DoS', async () => {
      const { vault } = await createVault('ValidPass!1234', FAST_KDF_PARAMS)

      const hugeMem = structuredClone(vault)
      hugeMem.slots.password.memory_kib = 10_000_000
      expect(validateVaultDocument(hugeMem)).toBe(false)

      const hugeIter = structuredClone(vault)
      hugeIter.slots.password.iterations = 999
      expect(validateVaultDocument(hugeIter)).toBe(false)

      const floatParallelism = structuredClone(vault)
      floatParallelism.slots.password.parallelism = 1.5
      expect(validateVaultDocument(floatParallelism)).toBe(false)
    })
  })
})
