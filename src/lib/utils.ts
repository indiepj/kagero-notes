import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { dateLocale, getLanguage, t } from '@/i18n'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDateTime(isoString: string): string {
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return isoString
  const digits = getLanguage() === 'ja' ? '2-digit' : undefined
  return date.toLocaleString(dateLocale(), {
    year: 'numeric',
    // In words outside Japanese: 1/2 is January in one country and February in another
    month: digits ?? 'short',
    day: digits ?? 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: digits ? undefined : false
  })
}

function textLines(markdown: string): string[] {
  return markdown
    .replace(/```[\s\S]*?(```|$)/g, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

/** What Kagero says of a checklist, for the note list; empty for any other note */
export function describeTasks(markdown: string): string {
  const tasks = textLines(markdown).filter((line) => /^(?:[-*+]|\d+[.)])\s+\[[ xX]\]\s/.test(line))
  if (tasks.length === 0) return ''
  const left = tasks.filter((line) => /\[ \]/.test(line)).length
  return left > 0 ? t('残り{0}件', left) : t('すべて済み')
}

/**
 * The words of a note on one line, for the note list, without any hidden value. Labels keep
 * their words ("ID、Pass").
 */
export function summarizeNote(markdown: string): string {
  const lines = textLines(markdown)

  // A table has a row of dashes; its cells then read as separate words
  const hasTable = lines.some((line) => /^[|:\s-]*-[|:\s-]*$/.test(line) && line.includes('|'))

  return lines
    .filter((line) => !/^#{1,6}\s/.test(line) && !/^[-*_|:\s]{3,}$/.test(line))
    .flatMap((line) => {
      const shown = line.replace(/`+[^`]*`+/g, '')
      return hasTable
        ? (shown.match(/(?:\\\||[^|])+/g) ?? []).map((cell) => cell.replace(/\\\|/g, '|'))
        : shown
    })
    .map((line) =>
      line
        .replace(/^\s*(?:>\s*)*(?:[-*+]|\d+[.)])?\s+/, '')
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/(\*\*|__|~~|==|\*)/g, '')
        .replace(/[\s:：。]+$/, '')
        .trim()
    )
    .filter(Boolean)
    .join(t('、'))
    .slice(0, 120)
}

const CONFLICT_PREFIX = /^\[(競合|復元競合) [^\]]*\]\s*/

/** Sync and backup restore keep a second version of a note under a marked title */
export function describeTitle(title: string): { name: string; conflict: 'sync' | 'backup' | null } {
  const match = title.match(CONFLICT_PREFIX)
  return {
    name: title.replace(CONFLICT_PREFIX, '') || t('題名なし'),
    conflict: !match ? null : match[1] === '競合' ? 'sync' : 'backup'
  }
}

/**
 * Unbiased cryptographic random integer in [0, max).
 * Uses rejection sampling to eliminate modulo bias.
 */
function secureRandomInt(max: number): number {
  if (max <= 0 || max > 0xffffffff) {
    throw new RangeError('max must be between 1 and 2^32 - 1')
  }
  const limit = Math.floor(0x100000000 / max) * max
  const buf = new Uint32Array(1)
  while (true) {
    globalThis.crypto.getRandomValues(buf)
    const val = buf[0]!
    if (val < limit) {
      return val % max
    }
  }
}

export interface PasswordGeneratorOptions {
  length: number
  uppercase: boolean
  lowercase: boolean
  numbers: boolean
  symbols: boolean
}

const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const LOWER = 'abcdefghijklmnopqrstuvwxyz'
const DIGITS = '0123456789'
const SYMBOLS = '!@#$%^&*-_=+'

/**
 * Generate a cryptographically random password with guaranteed character class coverage
 * and Fisher-Yates unbiased shuffle.
 */
export function generateSecurePassword(options: PasswordGeneratorOptions): string {
  const pools: string[] = []
  if (options.uppercase) pools.push(UPPER)
  if (options.lowercase) pools.push(LOWER)
  if (options.numbers) pools.push(DIGITS)
  if (options.symbols) pools.push(SYMBOLS)

  if (pools.length === 0) return ''

  const allChars = pools.join('')
  const length = Math.max(options.length, pools.length)
  const chars: string[] = []

  // Guarantee at least one character from each enabled pool
  for (const pool of pools) {
    chars.push(pool[secureRandomInt(pool.length)]!)
  }

  // Fill remaining positions uniformly
  for (let i = chars.length; i < length; i++) {
    chars.push(allChars[secureRandomInt(allChars.length)]!)
  }

  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1)
    ;[chars[i], chars[j]] = [chars[j]!, chars[i]!]
  }

  return chars.join('')
}

/** 例：20261222-1846（ダウンロードするファイル名用） */
export function formatFileTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`
}
