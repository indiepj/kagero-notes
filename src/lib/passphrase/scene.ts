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
  '{0}の中から{1}が出てきて、{2}を{3}に投げると、{4}が{5}を抱えて逃げた。',
  '{0}が{1}のふりをして、{2}と{3}をだますと、{4}が{5}を差し出した。',
  '{0}と{1}が踊ると、{2}が空から降ってきて、{3}と{4}が{5}に隠れた。',
  '{0}を{1}で磨くと、{2}が光り、{3}と{4}が{5}に吸い込まれた。',
  '{0}に{1}が生えて、{2}が{3}を植えると、{4}の木に{5}が実った。',
  '{0}が{1}を追いかけて、{2}と{3}を飛び越え、{4}に落ちて{5}を見つけた。',
  '{0}が{1}に手紙を書くと、{2}と{3}が{4}を連れて、{5}に引っ越してきた。'
]
