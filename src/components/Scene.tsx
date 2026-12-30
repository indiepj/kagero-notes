import { type TextKey, t } from '@/i18n'
import type { PassphraseWord } from '@/lib/passphrase/generate'

/** The words in a sentence, in bold. The rest of the sentence is not part of the master password */
export function Scene({ scene, words }: { scene: TextKey; words: PassphraseWord[] }) {
  return t(scene, ...words.map((_, i) => `{${i}}`))
    .split(/(\{\d\})/)
    .map((part) => {
      const word = /^\{\d\}$/.test(part) ? words[Number(part[1])] : null
      return word ? <strong key={part}>{word.kana || word.romaji}</strong> : part
    })
}
