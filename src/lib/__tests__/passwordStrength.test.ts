import { beforeAll, describe, expect, it } from 'vitest'
import { generatePassphrase } from '../passphrase/generate'
import { isAcceptedPassword, levelOf, loadEvaluator } from '../passwordStrength'

describe('new master passwords', () => {
  let rate: Awaited<ReturnType<typeof loadEvaluator>>
  beforeAll(async () => {
    rate = await loadEvaluator()
  })
  const accepted = (password: string) => isAcceptedPassword(password, rate(password))

  it('begins each level where the number of guesses says', () => {
    expect([0, 6, 8.9, 9, 11.99, 12, 16].map(levelOf)).toEqual([0, 1, 1, 2, 2, 3, 4])
  })

  it('refuses names, dates and words with decoration, however long', () => {
    for (const weak of ['Sakura2024!!', 'tanaka19850412', 'Password!2345', 'aaaaaaaaaaaaaaaa']) {
      expect([weak, accepted(weak)]).toEqual([weak, false])
      expect(['非常に弱い', '弱い', '普通']).toContain(rate(weak).label)
    }
  })

  it('accepts drawn words in both languages, and long random strings', async () => {
    for (const language of ['ja', 'en'] as const) {
      for (let i = 0; i < 20; i++) {
        expect(accepted((await generatePassphrase(language)).value)).toBe(true)
      }
    }
    expect(accepted('q7$Vz!m2Lk9x')).toBe(true)
  })

  it('refuses what is short, even if it is random', () => {
    expect(accepted('q7$Vz!m2Lk9')).toBe(false)
  })
})
