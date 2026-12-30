/**
 * ランダム単語パスフレーズの生成。
 *
 * 強さは「単語リストの語数」と「語数」だけで決まる（リスト自体は公開されている前提）。
 * そのため乱数は必ず crypto.getRandomValues を使い、偏りが出ないよう棄却サンプリングで選ぶ。
 */

const PASSPHRASE_SEPARATOR = '-'
export const DEFAULT_PASSPHRASE_WORD_COUNT = 6

export interface PassphraseWord {
  /** パスフレーズに使う綴り（日本語はローマ字、英語はそのままの綴り） */
  romaji: string
  /** 読みがな。英語の単語にはない */
  kana: string
}

export interface Passphrase {
  /** ハイフン区切りの文字列。これをそのままマスターパスワードとして使う */
  value: string
  words: PassphraseWord[]
  /** 攻撃者がリストと語数を知っている前提でのエントロピー（ビット） */
  bits: number
}

type RandomFill = (array: Uint32Array) => Uint32Array

const defaultFill: RandomFill = (array) => crypto.getRandomValues(array)

/**
 * 0 以上 max 未満の一様な整数を返す。
 * 2^32 を max で割り切れない端数の範囲は捨てて引き直す（余りによる偏りを防ぐ）。
 */
export function uniformRandomIndex(max: number, fill: RandomFill = defaultFill): number {
  if (!Number.isInteger(max) || max <= 0 || max > 2 ** 32) {
    throw new RangeError('max must be an integer between 1 and 2^32')
  }
  const limit = Math.floor(2 ** 32 / max) * max
  const buf = new Uint32Array(1)
  for (;;) {
    fill(buf)
    const x = buf[0]
    if (x < limit) return x % max
  }
}

export function buildPassphrase(
  list: readonly (readonly [string, string])[],
  count: number,
  fill: RandomFill = defaultFill
): Passphrase {
  if (!Number.isInteger(count) || count < 1) {
    throw new RangeError('count must be a positive integer')
  }
  if (list.length < 2 || list.length < count) {
    throw new RangeError('word list is too small')
  }
  // 同じ語が2回出ると覚えにくいので、出た語は引き直す。減る強さは6語で約0.02ビット
  const drawn = new Set<number>()
  while (drawn.size < count) drawn.add(uniformRandomIndex(list.length, fill))
  const words = [...drawn].map((i) => ({ romaji: list[i][0], kana: list[i][1] }))
  let bits = 0
  for (let i = 0; i < count; i++) bits += Math.log2(list.length - i)
  return {
    value: words.map((w) => w.romaji).join(PASSPHRASE_SEPARATOR),
    words,
    bits: Math.round(bits)
  }
}

/** 単語リストは大きいので、使う時に、使う言語の分だけ読み込む。どちらも1,024語で、強さは同じ */
export async function generatePassphrase(
  language: 'ja' | 'en' = 'ja',
  count: number = DEFAULT_PASSPHRASE_WORD_COUNT
): Promise<Passphrase> {
  if (language === 'en') {
    const { PASSPHRASE_WORDS_EN } = await import('./wordlist-en')
    return buildPassphrase(
      PASSPHRASE_WORDS_EN.map((word) => [word, ''] as const),
      count
    )
  }
  const { PASSPHRASE_WORDS_JA } = await import('./wordlist-ja')
  return buildPassphrase(PASSPHRASE_WORDS_JA, count)
}
