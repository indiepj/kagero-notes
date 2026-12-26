import { describe, expect, it } from 'vitest'
import { CryptoError, generateRecoveryKey, isValidRecoveryKey, parseRecoveryKey } from '../index'

describe('recoveryKey', () => {
  it('generates a formatted KG1 Crockford Base32 recovery key with 32-byte entropy', async () => {
    const { formatted, rawBytes } = await generateRecoveryKey()

    expect(rawBytes).toBeInstanceOf(Uint8Array)
    expect(rawBytes.byteLength).toBe(32)
    expect(formatted.startsWith('KG1-')).toBe(true)

    const body = formatted.slice(4).replace(/-/g, '')
    expect(body).toHaveLength(55)
    // Must never contain ambiguous Crockford characters I, L, O, U
    expect(body).not.toMatch(/[ILOU]/)
  })

  it('round-trips formatted key back to identical 32 raw bytes', async () => {
    const { formatted, rawBytes } = await generateRecoveryKey()
    const parsed = await parseRecoveryKey(formatted)

    expect(Array.from(parsed)).toEqual(Array.from(rawBytes))
    expect(await isValidRecoveryKey(formatted)).toBe(true)
  })

  it('K-2: normalizes lowercase, spaces, missing hyphens, and KGI/KGL prefix aliases', async () => {
    const { formatted, rawBytes } = await generateRecoveryKey()
    const lowerMessy = `  ${formatted.toLowerCase().replace(/-/g, ' ')}  `
    expect(Array.from(await parseRecoveryKey(lowerMessy))).toEqual(Array.from(rawBytes))

    const withI = `KGI-${formatted.slice(4)}`
    expect(Array.from(await parseRecoveryKey(withI))).toEqual(Array.from(rawBytes))

    const withL = `KGL-${formatted.slice(4).replace(/1/g, 'l').replace(/0/g, 'o')}`
    expect(Array.from(await parseRecoveryKey(withL))).toEqual(Array.from(rawBytes))
  })

  it('accepts a valid recovery key pasted without the KG1- prefix', async () => {
    const { formatted, rawBytes } = await generateRecoveryKey()
    const withoutPrefix = formatted.slice(4)

    const parsed = await parseRecoveryKey(withoutPrefix)
    expect(Array.from(parsed)).toEqual(Array.from(rawBytes))
  })

  it('detects single-character typos via 16-bit checksum', async () => {
    const { formatted } = await generateRecoveryKey()
    const chars = formatted.split('')
    // Flip a character inside the key body (index 5 is safely past "KG1-")
    chars[5] = chars[5] === 'A' ? 'B' : 'A'
    const corrupted = chars.join('')

    await expect(parseRecoveryKey(corrupted)).rejects.toMatchObject({
      name: 'CryptoError',
      code: 'CHECKSUM_MISMATCH'
    })
    expect(await isValidRecoveryKey(corrupted)).toBe(false)
  })

  it('K-2: rejects unsupported version prefix (KG2-) and unknown legacy prefix', async () => {
    const { formatted } = await generateRecoveryKey()
    const wrongVersion = `KG2-${formatted.slice(4)}`
    const legacyPrefix = `${['N', 'N', '1'].join('')}-${formatted.slice(4)}`

    await expect(parseRecoveryKey(wrongVersion)).rejects.toMatchObject({
      name: 'CryptoError',
      code: 'UNSUPPORTED_SCHEMA'
    })

    await expect(parseRecoveryKey(legacyPrefix)).rejects.toMatchObject({
      name: 'CryptoError',
      code: 'UNSUPPORTED_SCHEMA'
    })
  })

  it('rejects invalid length and illegal characters (e.g. U)', async () => {
    await expect(parseRecoveryKey('KG1-SHORT')).rejects.toBeInstanceOf(CryptoError)

    const { formatted } = await generateRecoveryKey()
    const withU = `${formatted.slice(0, 5)}U${formatted.slice(6)}`
    await expect(parseRecoveryKey(withU)).rejects.toMatchObject({
      code: 'INVALID_RECOVERY_KEY'
    })
  })

  it('generates distinct keys across repeated calls', async () => {
    const keys = new Set<string>()
    for (let i = 0; i < 20; i++) {
      const { formatted } = await generateRecoveryKey()
      keys.add(formatted)
    }
    expect(keys.size).toBe(20)
  })
})
