import { describe, expect, it, vi } from 'vitest'
import { buildCookieAad, sealCookiePayload } from '../../../../functions/api/cookieCrypto'
import {
  type Argon2idParams,
  buildNoteKeyAad,
  buildNotePayloadAad,
  buildRecoveryHkdfInfo,
  buildSlotAad,
  buildVaultSealAad,
  createVault,
  encryptNote,
  FORMAT_ID
} from '../index'

const encoder = new TextEncoder()
const FAST_KDF: Argon2idParams = {
  memoryKib: 1024,
  iterations: 1,
  parallelism: 1
}

describe('K-1: 暗号形式 ID (kagero-v1) の固定テスト（この値を変えると既存の全データが復号不能になる）', () => {
  it('FORMAT_ID と全ドメイン分離文字列のバイト列が固定値に一致すること（この値を変えると既存の全データが復号不能になる）', () => {
    expect(FORMAT_ID).toBe('kagero-v1')

    expect(buildSlotAad('vault-1', 'password', 1)).toEqual(
      encoder.encode('kagero-v1/vault-slot:["vault-1","password",1]')
    )
    expect(buildSlotAad('vault-1', 'recovery', 1)).toEqual(
      encoder.encode('kagero-v1/vault-slot:["vault-1","recovery",1]')
    )
    expect(buildNoteKeyAad('vault-1', 'note-1')).toEqual(
      encoder.encode('kagero-v1/note-key:["vault-1","note-1"]')
    )
    const slot = { salt: 's', iv: 'i', wrapped_key: 'w' }
    expect(
      buildVaultSealAad({
        schema_version: 1,
        vault_id: 'vault-1',
        version: 2,
        created_at: 'c',
        updated_at: 'u',
        slots: {
          password: { kdf: 'argon2id', memory_kib: 65536, iterations: 3, parallelism: 1, ...slot },
          recovery: { kdf: 'hkdf-sha256', ...slot, created_at: 'rc', updated_at: 'ru' }
        },
        seal: { iv: 'not', tag: 'part of it' }
      })
    ).toEqual(
      encoder.encode(
        'kagero-v1/vault-seal:[1,"vault-1",2,"c","u",["argon2id",65536,3,1,"s","i","w",null],["hkdf-sha256","s","i","w","rc","ru"]]'
      )
    )
    expect(buildNoteKeyAad('a:b', 'c')).not.toEqual(buildNoteKeyAad('a', 'b:c'))
    expect(
      buildNotePayloadAad(
        'vault-1',
        'note-1',
        '2026-01-01T00:00:00.000Z',
        '2026-01-02T00:00:00.000Z',
        null
      )
    ).toEqual(
      encoder.encode(
        'kagero-v1/note-payload:["vault-1","note-1","2026-01-01T00:00:00.000Z","2026-01-02T00:00:00.000Z",null]'
      )
    )
    expect(
      buildNotePayloadAad(
        'vault-1',
        'note-1',
        '2026-01-01T00:00:00.000Z',
        '2026-01-02T00:00:00.000Z',
        '2026-01-03T00:00:00.000Z'
      )
    ).toEqual(
      encoder.encode(
        'kagero-v1/note-payload:["vault-1","note-1","2026-01-01T00:00:00.000Z","2026-01-02T00:00:00.000Z","2026-01-03T00:00:00.000Z"]'
      )
    )
    expect(buildRecoveryHkdfInfo()).toEqual(encoder.encode('kagero-v1/recovery'))
    expect(buildCookieAad('kg_rt')).toEqual(encoder.encode('kagero-v1/cookie:kg_rt'))
  })

  it('実際の Web Crypto 呼び出しに kagero-v1 の AAD / HKDF info が渡されること', async () => {
    const deriveSpy = vi.spyOn(globalThis.crypto.subtle, 'deriveKey')
    const wrapSpy = vi.spyOn(globalThis.crypto.subtle, 'wrapKey')
    const encryptSpy = vi.spyOn(globalThis.crypto.subtle, 'encrypt')

    try {
      const { vault, vaultKey } = await createVault('FormatPinTest!12', FAST_KDF)
      const doc = await encryptNote(
        vault.vault_id,
        vaultKey,
        'note-pin',
        { title: 'Pin', content: 'Body' },
        {
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-01-02T00:00:00.000Z',
          deleted_at: null
        }
      )
      await sealCookiePayload('kg_rt', { ok: true }, btoa('0123456789abcdef0123456789abcdef'))

      const hkdfAlgo = deriveSpy.mock.calls[0]?.[0] as HkdfParams
      expect(new Uint8Array(hkdfAlgo.info as ArrayBuffer)).toEqual(
        encoder.encode('kagero-v1/recovery')
      )

      const wrapAads = wrapSpy.mock.calls.map((c) =>
        new TextDecoder().decode((c[3] as AesGcmParams).additionalData as Uint8Array)
      )
      expect(wrapAads).toContain(
        `kagero-v1/vault-slot:${JSON.stringify([vault.vault_id, 'password', 1])}`
      )
      expect(wrapAads).toContain(
        `kagero-v1/vault-slot:${JSON.stringify([vault.vault_id, 'recovery', 1])}`
      )
      expect(wrapAads).toContain(`kagero-v1/note-key:${JSON.stringify([vault.vault_id, doc.id])}`)

      const encAads = encryptSpy.mock.calls.map((c) =>
        new TextDecoder().decode((c[0] as AesGcmParams).additionalData as Uint8Array)
      )
      expect(encAads).toContain(
        `kagero-v1/note-payload:${JSON.stringify([
          vault.vault_id,
          'note-pin',
          '2026-01-01T00:00:00.000Z',
          '2026-01-02T00:00:00.000Z',
          null
        ])}`
      )
      expect(encAads).toContain('kagero-v1/cookie:kg_rt')
    } finally {
      deriveSpy.mockRestore()
      wrapSpy.mockRestore()
      encryptSpy.mockRestore()
    }
  })
})
