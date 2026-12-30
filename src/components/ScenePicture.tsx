import { useConfirm } from '@/context/ConfirmContext'
import { type TextKey, t } from '@/i18n'
import type { PassphraseWord } from '@/lib/passphrase/generate'

/**
 * Hands the sentence to ChatGPT, and with it all 6 words of the master password. ChatGPT sends
 * what is in the address as soon as it opens, so the warning has to come before.
 */
export function ScenePicture({ scene, words }: { scene: TextKey; words: PassphraseWord[] }) {
  const confirm = useConfirm()

  const open = async () => {
    const ok = await confirm({
      title: t('マスターパスワードがKageroの外に出ます'),
      description: t(
        'この文には、マスターパスワードの6語が全部入っています。送り先はOpenAIで、ChatGPTやブラウザの履歴にも残ります。それと、暗号化されたメモの両方を手に入れた人は、メモを読めます。不安なら、使わないでください。'
      ),
      confirmLabel: t('ChatGPTに送る'),
      tone: 'caution'
    })
    if (!ok) return
    const prompt = `${t('以下の文をイメージ化して。それぞれの登場人物には名前をキャプションして。')}\n${t(scene, ...words.map((w) => w.kana || w.romaji))}`
    window.open(
      `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`,
      '_blank',
      'noopener,noreferrer'
    )
  }

  return (
    <button
      type="button"
      onClick={() => void open()}
      className="kagero-hit kagero-link mt-1 text-sm"
    >
      {t('ChatGPTで絵にする')}
    </button>
  )
}
