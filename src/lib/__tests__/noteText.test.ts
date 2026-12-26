import { describe, expect, it } from 'vitest'
import { describeTasks, describeTitle, summarizeNote } from '../utils'

describe('summarizeNote', () => {
  it('shows the labels and plain text of a note, never what is between backticks', () => {
    expect(summarizeNote('- **ID**: `me`\n- **Pass**: `pw`\n\n3か月ごとに変更。')).toBe(
      'ID、Pass、3か月ごとに変更'
    )
    expect(summarizeNote('# 見出し\n[銀行](https://example.com) は駅前')).toBe('銀行 は駅前')
    expect(summarizeNote('```\nsecret\n```')).toBe('')
    expect(summarizeNote('```\nnever closed secret')).toBe('')
    expect(summarizeNote('`4071`')).toBe('')
  })

  it('reads the cells of a table as words, without its bars', () => {
    expect(summarizeNote('棚の裏。\n\n| 場所 | 番号 |\n|---|:-:|\n| 居間 | `12` |')).toBe(
      '棚の裏、場所、番号、居間'
    )
    expect(summarizeNote('場所 | 番号\n--- | ---\na\\|b | `x\\|y`')).toBe('場所、番号、a|b')
    expect(summarizeNote('ls | grep x')).toBe('ls | grep x')
  })

  it('counts what is left of a checklist', () => {
    expect(describeTasks('- [x] 電気\n- [ ] 水道\n1. [ ] 郵便')).toBe('残り2件')
    expect(describeTasks('- [x] 電気')).toBe('すべて済み')
    expect(describeTasks('- 電気\n- 水道')).toBe('')
  })
})

describe('describeTitle', () => {
  it('takes the mark off a second version and says where it came from', () => {
    expect(describeTitle('[競合 2026-12-23 18:46] 会社')).toEqual({
      name: '会社',
      conflict: 'sync'
    })
    expect(describeTitle('[復元競合 2026-12-23] 会社').conflict).toBe('backup')
    expect(describeTitle('')).toEqual({ name: '題名なし', conflict: null })
  })
})
