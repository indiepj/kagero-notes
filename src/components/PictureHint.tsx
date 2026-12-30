import { useToast } from '@/context/ToastContext'
import { type TextKey, t } from '@/i18n'
import { copyText } from '@/lib/copyText'
import type { PassphraseWord } from '@/lib/passphrase/generate'

/**
 * How to have generative AI draw the sentence. It holds all 6 words of the master password, so Kagero
 * advises against it first and does not send it. Copying is left to the reader.
 */
export function PictureHint({ scene, words }: { scene: TextKey; words: PassphraseWord[] }) {
  const { showSuccess, showError } = useToast()
  const prompt = `${t('以下の文をイメージ化して。それぞれの登場人物には名前をキャプションして。キャプションには、名前の前に登場順の番号を入れて。')}\n${t(scene, ...words.map((w) => w.kana || w.romaji))}`

  const copy = async () => {
    try {
      await copyText(prompt)
      showSuccess(t('コピーしました'))
    } catch {
      showError(t('コピーできませんでした'))
    }
  }

  return (
    <details className="mt-2 text-sm leading-relaxed">
      <summary className="cursor-pointer py-1 text-[var(--kagero-text)]">
        {t('生成AIで絵にして覚える（おすすめしません）')}
      </summary>
      <div className="space-y-2 pt-1">
        <p className="text-[var(--kagero-warn)]">
          {t(
            '漏れるおそれがあるので、おすすめはしません。この文にはマスターパスワードの6語が全部入っていて、生成AIを提供する会社に渡り、履歴にも残ることがあります。'
          )}
        </p>
        <p className="text-[var(--kagero-muted)]">
          {t(
            'ただ、絵にすると覚えやすくなることがあります。分かったうえで試すなら、次の文をコピーして、絵を作れる生成AIに貼り付けてください。'
          )}
        </p>
        <p
          data-testid="picture-prompt"
          className="select-all whitespace-pre-line rounded-xl border border-[var(--kagero-border)] p-3 text-[var(--kagero-text)]"
        >
          {prompt}
        </p>
        <button
          type="button"
          onClick={() => void copy()}
          className="kagero-btn-ghost kagero-action w-full"
        >
          {t('コピー')}
        </button>
      </div>
    </details>
  )
}
