import { AlertTriangle, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useModalBackHandler } from '@/hooks/useModalBackHandler'
import { getLanguage, type TextKey, t } from '@/i18n'
import { generatePassphrase, type Passphrase, type PassphraseWord } from '@/lib/passphrase/generate'
import { SCENES } from '@/lib/passphrase/scene'
import { IconButton } from './IconButton'

interface PassphraseGeneratorProps {
  /** 生成したパスフレーズをマスターパスワード欄に入れる */
  onUse: (value: string) => void
  /** 値が増えるたびに生成（または再抽選）を実行する */
  trigger?: number
  /** 「使う」を押した後に出す案内 */
  usedHint?: string
  /** true のとき入力欄の上などに置く主ボタン風の見た目にする */
  prominent?: boolean
}

/** 引き直しがこの回数を超えたら、選り好みしすぎない旨を出す */
const REDRAW_WARNING_THRESHOLD = 5

/** The words in a sentence, in bold. The rest of the sentence is not part of the master password */
function Scene({ scene, words }: { scene: TextKey; words: PassphraseWord[] }) {
  return t(scene, ...words.map((_, i) => `{${i}}`))
    .split(/(\{\d\})/)
    .map((part) => {
      const word = /^\{\d\}$/.test(part) ? words[Number(part[1])] : null
      return word ? <strong key={part}>{word.kana || word.romaji}</strong> : part
    })
}

export function PassphraseGenerator({
  onUse,
  trigger,
  usedHint = t('このあとの確かめる画面では、覚える練習を兼ねて、自分で入力してください。'),
  prominent = false
}: PassphraseGeneratorProps) {
  const [phrase, setPhrase] = useState<Passphrase | null>(null)
  const [scene, setScene] = useState(0)
  const [draws, setDraws] = useState(0)
  const [used, setUsed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const draw = useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      setPhrase(await generatePassphrase(getLanguage()))
      setDraws((n) => n + 1)
      setUsed(false)
    } catch {
      setError(
        t(
          'マスターパスワードの候補を作れませんでした。ページを読み込み直して、もう一度お試しください。'
        )
      )
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (trigger) {
      void draw()
    }
  }, [trigger, draw])

  const close = useCallback(() => {
    setPhrase(null)
    setDraws(0)
    setError('')
  }, [])

  useModalBackHandler(phrase !== null, 'passphrase-sheet', close)

  useEffect(() => {
    if (!phrase) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        close()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [phrase, close])

  return (
    <>
      <div className="space-y-1">
        <button
          type="button"
          onClick={() => void draw()}
          disabled={busy}
          className={
            prominent ? 'kagero-btn-ghost w-full' : 'kagero-link text-sm disabled:opacity-50'
          }
        >
          {t('ランダムな単語で作る')}
        </button>
        {error && (
          <p role="alert" className="text-sm text-[var(--kagero-warn)]">
            {error}
          </p>
        )}
        {used && !phrase && usedHint && (
          <p className="text-sm text-[var(--kagero-accent)]">{usedHint}</p>
        )}
      </div>

      {phrase &&
        createPortal(
          // biome-ignore lint/a11y/noStaticElementInteractions: Backdrop dismiss; Escape key is handled globally on window
          // biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop dismiss; Escape key is handled globally on window
          <div
            className="fixed inset-0 z-[60] flex items-end justify-center bg-[var(--kagero-text)]/60 sm:items-center sm:p-4"
            onClick={close}
          >
            {/* biome-ignore lint/a11y/useKeyWithClickEvents: Stops click propagation to backdrop */}
            <div
              role="dialog"
              aria-modal="true"
              aria-label={t('マスターパスワードの候補')}
              onClick={(e) => e.stopPropagation()}
              className="vault-backdrop relative flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-[var(--kagero-border)] safe-bottom sm:max-w-md sm:rounded-3xl sm:border"
            >
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-5 sm:p-6">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-base font-semibold text-[var(--kagero-text)]">
                      {t('ランダムに引いた{0}語', phrase.words.length)}
                    </p>
                    <p className="text-sm text-[var(--kagero-muted)]">
                      {t('1,024語の単語表から（約{0}ビット）', phrase.bits)}
                    </p>
                  </div>
                  <IconButton
                    icon={X}
                    label={t('マスターパスワードの候補を閉じる')}
                    onClick={close}
                    className="-mr-3 shrink-0"
                  />
                </div>

                <code
                  data-testid="passphrase-value"
                  className="block [overflow-wrap:anywhere] rounded-xl border border-[var(--kagero-border)] bg-[var(--kagero-bg)]/80 px-3.5 py-2.5 font-mono text-sm text-[var(--kagero-text)]"
                >
                  {phrase.value}
                </code>

                <div className="space-y-1">
                  <p
                    data-testid="passphrase-scene"
                    className="text-base leading-relaxed text-[var(--kagero-text)]"
                  >
                    <Scene scene={SCENES[scene]} words={phrase.words} />
                  </p>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setScene((n) => (n + 1) % SCENES.length)}
                      className="kagero-hit kagero-link text-sm"
                    >
                      {t('別の文にする')}
                    </button>
                    <span className="text-xs tabular-nums text-[var(--kagero-muted)]">
                      {scene + 1}/{SCENES.length}
                    </span>
                  </div>
                </div>

                <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
                  {t(
                    'ハイフンも含めて、このとおりに紙に書き写してください。単語は差し替えないでください。文は覚えるための手がかりで、マスターパスワードには入りません。'
                  )}
                </p>

                {draws > REDRAW_WARNING_THRESHOLD && (
                  <p className="flex items-start gap-1.5 text-sm text-[var(--kagero-warn)]">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {t(
                      '引き直しは数回までにしてください。選り好みするほど、予測しやすくなります。'
                    )}
                  </p>
                )}

                <div className="kagero-actions pt-1">
                  <button
                    type="button"
                    onClick={() => void draw()}
                    disabled={busy}
                    className="kagero-btn-ghost"
                  >
                    {t('引き直す')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onUse(phrase.value)
                      setUsed(true)
                      setPhrase(null)
                      setDraws(0)
                    }}
                    className="kagero-btn-primary"
                  >
                    {t('このマスターパスワードを使う')}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  )
}
