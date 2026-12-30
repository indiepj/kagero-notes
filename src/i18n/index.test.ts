import { afterEach, describe, expect, it } from 'vitest'
import { getLanguage, setLanguage, t } from '.'
import { en } from './en'

const JAPANESE = /[ぁ-んァ-ヶ一-龠、。「」]/
const sources = import.meta.glob(
  [
    '/src/**/*.{ts,tsx}',
    '!/src/**/*.test.*',
    '!/src/i18n/**',
    '!/src/lib/passphrase/wordlist-*',
    '!/src/lib/sampleNotes.ts'
  ],
  { query: '?raw', import: 'default', eager: true }
) as Record<string, string>

afterEach(() => setLanguage('ja'))

describe('language', () => {
  it('shows Japanese as written, and English from the list', () => {
    expect(t('設定')).toBe('設定')
    expect(t('緊急用リカバリーキー‖文中')).toBe('緊急用リカバリーキー')
    setLanguage('en')
    expect(document.documentElement.lang).toBe('en')
    expect(t('設定')).toBe('Settings')
    expect(t('{0}件のメモを保存しました', 1)).toBe('Saved 1 note')
    expect(t('{0}件のメモを保存しました', 3)).toBe('Saved 3 notes')
  })

  it('follows the device until a language is chosen', () => {
    setLanguage('auto')
    expect(localStorage.getItem('kagero-language')).toBeNull()
    setLanguage('en')
    expect(localStorage.getItem('kagero-language')).toBe('en')
    expect(getLanguage()).toBe('en')
  })

  it('has English without Japanese in it, and with the same values', () => {
    const values = (text: string) =>
      [...new Set([...text.matchAll(/\{(\d)/g)].map((m) => m[1]))].sort().join()
    for (const [ja, english] of Object.entries(en)) {
      expect(english, ja).not.toMatch(JAPANESE)
      expect(values(english), ja).toBe(values(ja))
    }
  })

  it('uses every text in the list', () => {
    const all = Object.values(sources).join('\n')
    const unused = Object.keys(en).filter(
      (key) => !all.includes(key.replaceAll('\\', '\\\\').replaceAll("'", "\\'"))
    )
    expect(unused).toEqual([])
  })

  it('leaves no Japanese on a screen outside t()', () => {
    // Written into notes, or read back from them, and so the same in every language
    const data = /競合|無題|'日本語'|:：。\]|は\$|月\$\{day\}日/
    const strays = Object.entries(sources).flatMap(([file, source]) => {
      const bare = source
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|\s)\/\/.*$/gm, '')
        .replace(/\bt\(\s*'(?:[^'\\]|\\.)*'/g, '')
      return bare
        .split('\n')
        .filter((line) => JAPANESE.test(line) && !data.test(line))
        .map((line) => `${file}: ${line.trim()}`)
    })
    // Their texts are typed as keys, and go through t() where they are shown
    const keys = /^\/src\/lib\/(passwordStrength|passphrase\/scene)\.ts/
    expect(strays.filter((line) => !keys.test(line))).toEqual([])
  })
})
