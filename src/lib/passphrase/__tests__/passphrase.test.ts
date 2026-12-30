import { describe, expect, it } from 'vitest'
import { en } from '@/i18n/en'
import {
  buildPassphrase,
  DEFAULT_PASSPHRASE_WORD_COUNT,
  generatePassphrase,
  uniformRandomIndex
} from '../generate'
import { SCENES } from '../scene'
import { PASSPHRASE_WORDS_EN } from '../wordlist-en'
import { PASSPHRASE_WORDS_JA } from '../wordlist-ja'

// ヘボン式と訓令式で綴りが同じになる仮名だけの対応表（単語リストのルールそのもの）
const ROWS: [string, string][] = [
  ['', 'あいうえお'],
  ['k', 'かきくけこ'],
  ['g', 'がぎぐげご'],
  ['s', 'さ_すせそ'],
  ['z', 'ざ_ずぜぞ'],
  ['t', 'た__てと'],
  ['d', 'だ__でど'],
  ['n', 'なにぬねの'],
  ['h', 'はひ_へほ'],
  ['b', 'ばびぶべぼ'],
  ['m', 'まみむめも'],
  ['p', 'ぱぴぷぺぽ'],
  ['r', 'らりるれろ']
]
const KANA: Record<string, string> = { や: 'ya', ゆ: 'yu', よ: 'yo', わ: 'wa', ん: 'n' }
for (const [c, row] of ROWS) {
  ;[...row].forEach((k, i) => {
    if (k !== '_') KANA[k] = c + 'aiueo'[i]
  })
}
const SMALL: Record<string, string> = { ゃ: 'ya', ゅ: 'yu', ょ: 'yo' }
const YOON_BASE = 'きぎにひびぴみり'

function toHiragana(s: string): string {
  return [...s]
    .map((ch) => (ch >= 'ァ' && ch <= 'ヶ' ? String.fromCharCode(ch.charCodeAt(0) - 0x60) : ch))
    .join('')
}

function kanaToRomaji(kana: string): string | null {
  const chars = [...toHiragana(kana)]
  let out = ''
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    if (ch in SMALL) {
      if (i === 0 || !YOON_BASE.includes(chars[i - 1])) return null
      out = out.slice(0, -1) + SMALL[ch]
      continue
    }
    const r = KANA[ch]
    if (!r) return null
    if (ch === 'ん' && i + 1 < chars.length) {
      const next = KANA[chars[i + 1]]
      if (!next || /^[aiueoynbmp]/.test(next)) return null
    }
    out += r
  }
  return out
}

function sequenceFill(values: number[]) {
  let i = 0
  return (array: Uint32Array) => {
    array[0] = values[i++ % values.length]
    return array
  }
}

describe('PASSPHRASE_WORDS_JA', () => {
  it('has exactly 1024 words (10 bits per word)', () => {
    expect(PASSPHRASE_WORDS_JA.length).toBe(1024)
  })

  it('has no duplicate romaji', () => {
    const set = new Set(PASSPHRASE_WORDS_JA.map(([r]) => r))
    expect(set.size).toBe(PASSPHRASE_WORDS_JA.length)
  })

  it('uses only lowercase a-z, 3 to 10 letters', () => {
    for (const [romaji] of PASSPHRASE_WORDS_JA) {
      expect(romaji, romaji).toMatch(/^[a-z]{3,10}$/)
    }
  })

  it('contains no spelling that differs between Hepburn and Kunrei, and no long vowels', () => {
    const banned = /shi|chi|tsu|fu|ji|sh|ch|j|aa|ii|uu|ee|oo|ou|ei|si|ti|tu|hu|zi|[cfqvxl]/
    for (const [romaji] of PASSPHRASE_WORDS_JA) {
      expect(romaji, romaji).not.toMatch(banned)
    }
  })

  it('romaji is exactly derived from the kana by the list rules', () => {
    for (const [romaji, kana] of PASSPHRASE_WORDS_JA) {
      expect(kanaToRomaji(kana), `${kana} -> ${romaji}`).toBe(romaji)
    }
  })
})

describe('PASSPHRASE_WORDS_EN', () => {
  const words = new Set(PASSPHRASE_WORDS_EN)

  it('has exactly 1024 different words (10 bits per word), 3 to 9 lowercase letters each', () => {
    expect(PASSPHRASE_WORDS_EN.length).toBe(1024)
    expect(words.size).toBe(1024)
    for (const word of words) expect(word, word).toMatch(/^[a-z]{3,9}$/)
  })

  it('has no two words one slip apart', () => {
    // Two words one changed letter apart leave the same thing behind when that letter is blanked
    const blanked = new Map<string, string>()
    const pairs: string[] = []
    for (const word of words) {
      for (let i = 0; i < word.length; i++) {
        const blank = `${word.slice(0, i)}_${word.slice(i + 1)}`
        if (blanked.has(blank)) pairs.push(`${blanked.get(blank)} ${word}`)
        blanked.set(blank, word)
        const short = word.slice(0, i) + word.slice(i + 1)
        if (words.has(short)) pairs.push(`${short} ${word}`)
        const swapped = word.slice(0, i) + (word[i + 1] ?? '') + word[i] + word.slice(i + 2)
        if (swapped !== word && words.has(swapped)) pairs.push(`${swapped} ${word}`)
      }
    }
    expect(pairs).toEqual([])
  })
})

describe('SCENES', () => {
  it('has a place for each of the 6 words, once and in order, in both languages', () => {
    const places = (text: string) => [...text.matchAll(/\{(\d)\}/g)].map((m) => m[1]).join('')
    for (const scene of SCENES) {
      expect(places(scene), scene).toBe('012345')
      expect(places(en[scene]), en[scene]).toBe('012345')
    }
  })
})

describe('uniformRandomIndex', () => {
  it('rejects values in the biased tail and draws again', () => {
    // max=3: limit = floor(2^32/3)*3 = 4294967295 なので、0xFFFFFFFF は捨てられる
    const fill = sequenceFill([0xffffffff, 5])
    expect(uniformRandomIndex(3, fill)).toBe(5 % 3)
  })

  it('throws on invalid max', () => {
    expect(() => uniformRandomIndex(0)).toThrow(RangeError)
    expect(() => uniformRandomIndex(1.5)).toThrow(RangeError)
  })

  it('stays within range with the real CSPRNG', () => {
    for (let i = 0; i < 2000; i++) {
      const n = uniformRandomIndex(2048)
      expect(n).toBeGreaterThanOrEqual(0)
      expect(n).toBeLessThan(2048)
    }
  })
})

describe('buildPassphrase', () => {
  const list = [
    ['kumo', 'くも'],
    ['ringo', 'りんご'],
    ['kagi', 'かぎ'],
    ['semi', 'せみ']
  ] as const

  it('joins words with a hyphen and reports bits', () => {
    const p = buildPassphrase(list, 3, sequenceFill([0, 1, 2]))
    expect(p.value).toBe('kumo-ringo-kagi')
    expect(p.words.map((w) => w.kana)).toEqual(['くも', 'りんご', 'かぎ'])
    expect(p.bits).toBe(5)
  })

  it('never repeats a word', () => {
    const p = buildPassphrase(list, 3, sequenceFill([1, 1, 2, 1, 3]))
    expect(p.value).toBe('ringo-kagi-semi')
  })

  it('rejects a non-positive count', () => {
    expect(() => buildPassphrase(list, 0)).toThrow(RangeError)
    expect(() => buildPassphrase(list, 5)).toThrow(RangeError)
  })
})

describe('generatePassphrase', () => {
  it('produces the default number of words from the Japanese list', async () => {
    const p = await generatePassphrase()
    expect(p.words).toHaveLength(DEFAULT_PASSPHRASE_WORD_COUNT)
    expect(p.value.split('-')).toHaveLength(DEFAULT_PASSPHRASE_WORD_COUNT)
    expect(p.bits).toBe(60)
    const known = new Set(PASSPHRASE_WORDS_JA.map(([r]) => r))
    for (const w of p.words) expect(known.has(w.romaji)).toBe(true)
  })

  it('draws from the English list with the same strength', async () => {
    const p = await generatePassphrase('en')
    expect(p.words).toHaveLength(DEFAULT_PASSPHRASE_WORD_COUNT)
    expect(p.bits).toBe(60)
    const known = new Set(PASSPHRASE_WORDS_EN)
    for (const w of p.words) expect(known.has(w.romaji)).toBe(true)
  })
})
