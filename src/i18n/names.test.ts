import { describe, expect, it } from 'vitest'
import { en } from './en'

/*
 * One thing, one name, even where it reads heavily: a recovery key called just "key" was taken for
 * the encryption key, which is something else. The names are listed in AGENTS.md.
 */
const pages = Object.values(
  import.meta.glob(['/README.md', '/public/privacy.html'], {
    query: '?raw',
    import: 'default',
    eager: true
  }) as Record<string, string>
)
const pagesInEnglish = Object.values(
  import.meta.glob(['/README.en.md', '/public/privacy-en.html'], {
    query: '?raw',
    import: 'default',
    eager: true
  }) as Record<string, string>
)

const japanese = [...Object.keys(en), ...pages]
const english = [...Object.values(en), ...pagesInEnglish]

/** What is left of each text around the shortened name, for a message that shows where it is */
const found = (texts: string[], shortened: RegExp) =>
  texts.flatMap((text) =>
    [...text.matchAll(shortened)].map((m) => text.slice(Math.max(0, m.index - 20), m.index + 20))
  )

// Without code: names of files, fields and commands are what they are
const designDocuments = Object.values(
  import.meta.glob(['/docs/*.md', '/SECURITY.md', '/CONTRIBUTING.md'], {
    query: '?raw',
    import: 'default',
    eager: true
  }) as Record<string, string>
).map((text) => text.replace(/```[\s\S]*?```|`[^`]*`|\]\([^)]*\)/g, ''))

describe('names', () => {
  it('uses the same names in the design documents', () => {
    expect(found(designDocuments, /(?<!緊急用)リカバリ/g)).toEqual([])
    expect(found(designDocuments, /(?<!Google )\bDrive\b/g)).toEqual([])
    expect(found(designDocuments, /控え|運営者|パスフレーズ/g)).toEqual([])
  })

  it('never shortens the recovery key', () => {
    expect(found(japanese, /(?<!緊急用)リカバリ/g)).toEqual([])
    // The keys of a keyboard are another matter
    expect(found(japanese, /(?<!緊急用リカバリー|矢印)キー(?!ボード|を押す)/g)).toEqual([])
    expect(found(english, /(?<!recovery |encryption |note |a |arrow )\bkeys?\b/gi)).toEqual([])
  })

  it('never shortens the encryption key', () => {
    expect(found(japanese, /(?<!暗号|メモの)鍵/g)).toEqual([])
  })

  it('never shortens Google Drive', () => {
    expect(found(japanese, /(?<!Google )Drive/g)).toEqual([])
    expect(found(english, /(?<!Google )\bDrive\b/g)).toEqual([])
  })

  it('says master password for the master password, and password only for others', () => {
    expect(found(japanese, /パスフレーズ|控え/g)).toEqual([])
    expect(found(english, /(?<!lib\/)passphrase/gi)).toEqual([])
    const others =
      /^(パスワード|パスワードを作る|パスワードをコピーしました|よく使われているパスワード|Kageroを開くたびに入力する、ただひとつの|パスワード、暗証番号)|パスワードを破る|「パスワードを保存しますか|Googleアカウントのパスワード|メモに書いてあるパスワード/
    const shortened = Object.keys(en).filter(
      (text) => /(?<!マスター)パスワード/.test(text) && !others.test(text)
    )
    expect(shortened).toEqual([])
  })
})
