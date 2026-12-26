import type { Language } from '@/i18n'

interface SampleNote {
  title: string
  content: string
}

/** Made-up notes for trying the app out, one of each kind: none of the values is real */
const JA: SampleNote[] = [
  {
    title: '銀行のネット口座',
    content:
      '- **ID**: `dummy-0001`\n- **Pass**: `dummy-pass-1`\n\n## 電話で聞かれること\n- 合言葉は `だみーの犬`\n- 支店は駅前店'
  },
  { title: '玄関の番号', content: '`0000`' },
  {
    title: '引っ越しの手続き',
    content: '- [x] 転出届を出す\n- [x] 電気を止める\n- [ ] 水道を止める\n- [ ] 郵便の転送を頼む'
  },
  {
    title: '実家のWi-Fi',
    content: 'dummy-home-5G\n`dummy-wifi-key`\nルーターは居間の棚の裏。'
  },
  {
    title: '鍵の番号',
    content:
      '| 場所 | 番号 |\n|---|---|\n| 物置 | `11` |\n| 自転車 | `222` |\n| 旅行かばん | `333` |'
  },
  {
    title: '会社のメール（経理部の共用で、月末の締めの前日にも必ず確認するもの）',
    content: '- **ID**: `keiri@example.com`\n- **Pass**: `dummy-pass-2`\n\n3か月ごとに変更。'
  },
  { title: 'お祝いとお返しの控え', content: '甲さん 1万円\n乙さん 5千円\n\nお返しは春までに。' },
  {
    title: '保険の連絡先',
    content: '入院したら5日以内に電話。番号は `00-0000-0000` で、証券番号は `D-0000` です。'
  },
  { title: '', content: '題名のないメモ。書きかけのまま閉じると、こうなる。' },
  {
    title: '長い覚え書き',
    content: `# 大きい見出し\n\n${'長い文章がどう折り返すかを見るための段落です。'.repeat(8)}\n\n> 引用した一文\n\n1. 番号の付いた項目\n2. **太字**と*斜体*\n3. [リンク](https://example.com)\n\n${'スクロールするだけの長さがあるかも確かめます。'.repeat(10)}`
  }
]

const EN: SampleNote[] = [
  {
    title: 'Online bank',
    content:
      '- **ID**: `dummy-0001`\n- **Pass**: `dummy-pass-1`\n\n## Asked on the phone\n- First pet: `Dummy the dog`\n- Branch: Station Square'
  },
  { title: 'Front door', content: '`0000`' },
  {
    title: 'Moving house',
    content:
      '- [x] Tell the city office\n- [x] Stop the power\n- [ ] Stop the water\n- [ ] Forward the mail'
  },
  {
    title: 'Wi-Fi at my parents’',
    content: 'dummy-home-5G\n`dummy-wifi-key`\nThe router is behind the shelf.'
  },
  {
    title: 'Lock numbers',
    content:
      '| Where | Number |\n|---|---|\n| Shed | `11` |\n| Bicycle | `222` |\n| Suitcase | `333` |'
  },
  {
    title: 'Work email (shared by accounting, and to be checked the day before every month-end)',
    content:
      '- **ID**: `accounts@example.com`\n- **Pass**: `dummy-pass-2`\n\nChanged every 3 months.'
  },
  { title: 'Gifts to return', content: 'A: 100\nB: 50\n\nReturn them by spring.' },
  {
    title: 'Insurance',
    content:
      'Call within 5 days of going to hospital. The number is `00-0000-0000` and the policy is `D-0000`.'
  },
  { title: '', content: 'A note without a title, as when it is closed half-written.' },
  {
    title: 'A long note',
    content: `# A large heading\n\n${'A paragraph to see how long text wraps. '.repeat(10)}\n\n> A quoted sentence\n\n1. A numbered item\n2. **Bold** and *italic*\n3. [A link](https://example.com)\n\n${'It is also long enough to scroll. '.repeat(14)}`
  }
]

export const sampleNotes = (language: Language): SampleNote[] => (language === 'ja' ? JA : EN)
