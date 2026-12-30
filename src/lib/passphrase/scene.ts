import type { TextKey } from '@/i18n'

/**
 * Sentences that put the 6 words into one scene. Every word fits every place, and the words keep
 * their order. The sentences are public and are not part of the master password, so choosing
 * another one changes nothing about its strength.
 */
export const SCENES: readonly TextKey[] = [
  '{0}が{1}をくすぐると、{2}と{3}が飛び出し、{4}が{5}に化けた。',
  '{0}と{1}が、{2}の上に{3}を並べると、{4}から{5}が出てきた。',
  '{0}をかぶった{1}が、{2}と{3}をかついで、{4}に乗って{5}に会いに行った。',
  '{0}の中から{1}が出てきて、{2}を{3}に投げると、{4}が{5}を抱えて逃げた。'
]
