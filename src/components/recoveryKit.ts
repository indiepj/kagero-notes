import { t } from '@/i18n'

/** リカバリーキーの入力欄に添える案内（取り込み時にハイフン・空白・大小文字・O/I/L は吸収される） */
export const recoveryKeyInputHint = () =>
  t('ハイフンや空白は、あってもなくてもかまいません。小文字でも読み取れます。')
