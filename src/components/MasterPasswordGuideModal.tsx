import {
  AlertTriangle,
  Ban,
  BookOpen,
  CalendarClock,
  Copy,
  Keyboard,
  ShieldCheck,
  X
} from 'lucide-react'
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { useModalBackHandler } from '@/hooks/useModalBackHandler'
import { getLanguage, t } from '@/i18n'
import { IconButton } from './IconButton'

interface MasterPasswordGuideModalProps {
  onClose: () => void
  onStartGenerate: () => void
}

// 例の単語は Kagero の単語リスト（src/lib/passphrase/wordlist-ja.ts と wordlist-en.ts）に実在するものだけを使う。
// ガイドに載った時点で公開情報なので、そのまま使わせない。
export const EXAMPLE_PASSPHRASES = {
  ja: 'semi-tanuki-kagi-ringo-kumo-hasami',
  en: 'otter-bicycle-pancake-moonlight-teapot-orchestra'
} as const
const exampleScene = () => t('蝉とたぬきが鍵を開けると、りんごの雲からはさみが降ってきた')

const steps = () =>
  [
    {
      key: 'pick',
      title: t('単語は自分で選ばず、Kageroに引かせる'),
      desc: t(
        'マスターパスワードを決める画面で「ランダムな単語で作る」を押すと、Kageroが2,048語の日本語の単語表から6語を引きます。人が「適当に」選んだ単語には偏りが出るので、自分では選ばないでください。'
      )
    },
    {
      key: 'join',
      title: t('出てきた6語を、そのまま使う'),
      desc: t(
        'ハイフンも含めて、出てきたとおりに使います。単語を差し替えると、その部分は自分で考えた文と同じ弱さになります。引き直しは数回までにしてください。大文字や記号を足しても、強度はほとんど変わりません。'
      )
    },
    {
      key: 'scene',
      title: t('単語で場面を作って覚える'),
      desc: t('ありえない場面ほど記憶に残ります。文字列ではなく、場面を思い出してください。')
    }
  ] as const

const avoid = () =>
  [
    {
      title: t('自分で考えた文、歌詞、口癖'),
      desc: t(
        '人が考える文は予測しやすく、有名なフレーズは、パスワードを破るための候補リストに入っています。'
      )
    },
    {
      title: t('語呂合わせの数字'),
      desc: t('「39（サンキュー）」のような定番は、最初に試されます。')
    },
    {
      title: t('文字の置き換えや末尾の「1!」'),
      desc: t(
        'a→@、i→1のような置き換えは、パスワードを破るツールが最初から全部試します。強く見えるだけです。'
      )
    },
    {
      title: t('名前、誕生日、ペットの名前'),
      desc: t('SNSなどから割り出されます。')
    }
  ] as const

const tips = () =>
  [
    {
      title: t('最初の2週間は毎日打つ'),
      desc: t('1日に数回、場面を思い浮かべながら入力します。覚えるのに一番効くのは繰り返しです。'),
      Icon: Keyboard
    },
    {
      title: t('紙に書き写して、緊急用リカバリーキーと一緒に保管する'),
      desc: t(
        'Kageroはマスターパスワードをどこにも保存しません。紙に書き写して、緊急用リカバリーキーと一緒に金庫などに保管してください。緊急用リカバリーキーはそれだけでメモを開けるので、一緒に置いても危険は増えません。財布には入れないでください。'
      ),
      Icon: BookOpen
    },
    {
      title: t('ブラウザには保存しない'),
      desc: t(
        'ブラウザから「パスワードを保存しますか？」と聞かれたら、「保存しない」を選んでください。保存先がGoogleアカウントだと、同期したメモと同じアカウントにマスターパスワードが並んでしまいます。'
      ),
      Icon: Ban
    },
    {
      title: t('ほかのサービスで使い回さない'),
      desc: t('ほかのサービスから漏れると、そのままKageroでも試されます。'),
      Icon: Copy
    },
    {
      title: t('定期的に変えなくていい'),
      desc: t(
        '人に知られたおそれがあるときだけで十分です。そのときは、設定の「緊急用リカバリーキーと一緒に作り直す」を使ってください。'
      ),
      Icon: CalendarClock
    }
  ] as const

export function MasterPasswordGuideModal({
  onClose,
  onStartGenerate
}: MasterPasswordGuideModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  useFocusTrap(dialogRef, true)
  useModalBackHandler(true, 'master-password-guide', onClose)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [onClose])

  return createPortal(
    // biome-ignore lint/a11y/noStaticElementInteractions: Backdrop dismiss; Escape key is handled globally on window
    // biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop dismiss; Escape key is handled globally on window
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[var(--kagero-text)]/60 sm:p-4"
      onClick={onClose}
    >
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Stops click propagation to backdrop */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('マスターパスワードの作り方')}
        onClick={(e) => e.stopPropagation()}
        className="vault-backdrop relative flex h-dvh w-full flex-col overflow-hidden safe-top sm:h-auto sm:max-h-[90dvh] sm:max-w-2xl sm:rounded-3xl sm:border sm:border-[var(--kagero-border)]"
      >
        {/* Header */}
        <header className="relative shrink-0 overflow-hidden">
          <div className="relative z-10 flex items-start justify-between gap-3 px-5 pt-5 pb-3 sm:px-6">
            <div className="space-y-1.5">
              <h2 className="kagero-title-sm text-xl leading-snug text-[var(--kagero-text)]">
                {t('マスターパスワードの作り方')}
                <span className="ml-1.5 inline-block font-[family-name:var(--kagero-font)] text-xs font-normal tracking-normal text-[var(--kagero-muted)]">
                  {t('（2026年冬）')}
                </span>
              </h2>
              <span className="mt-1 flex items-center gap-1.5 text-sm text-[var(--kagero-muted)]">
                <ShieldCheck className="h-3.5 w-3.5" />
                {t('ランダムに引いた6語を使う')}
              </span>
            </div>
            <IconButton
              icon={X}
              label={t('ガイドを閉じる')}
              onClick={onClose}
              className="-mr-3 shrink-0"
            />
          </div>
        </header>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-2 sm:px-6">
          <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
            {t(
              '保存したメモやバックアップを手に入れた人は、手元のパソコンでマスターパスワードを何度でも試せます。それを防ぐ守りは、マスターパスワードの強度だけです。'
            )}
          </p>

          {/* 1. How to make it */}
          <section className="kagero-section space-y-4 p-4">
            <h3 className="text-sm font-semibold text-[var(--kagero-text)]">
              {t('3ステップで作るマスターパスワード')}
            </h3>

            <ol className="space-y-3">
              {steps().map((step, i) => (
                <li key={step.key} className="flex items-start gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--kagero-accent)]/15 text-xs font-semibold text-[var(--kagero-accent)]">
                    {i + 1}
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-semibold text-[var(--kagero-text)]">{step.title}</p>
                    <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
                      {step.desc}
                    </p>
                    {step.key === 'pick' && (
                      <button
                        type="button"
                        onClick={onStartGenerate}
                        className="kagero-btn-ghost kagero-action mt-2"
                      >
                        {t('今すぐランダムな単語で作る')}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ol>

            {/* Example */}
            <div className="space-y-2 rounded-xl border border-[var(--kagero-accent)]/35 bg-[var(--kagero-accent)]/[0.06] p-3">
              <p className="text-sm font-semibold text-[var(--kagero-muted)]">{t('例')}</p>
              <code className="block break-all font-mono text-sm font-semibold text-[var(--kagero-accent)]">
                {EXAMPLE_PASSPHRASES[getLanguage()]}
              </code>
              <p className="text-sm text-[var(--kagero-text)]">{t('場面：{0}', exampleScene())}</p>
              <p className="flex items-start gap-1.5 text-sm font-semibold text-[var(--kagero-warn)]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                {t('この例は使わないでください。ここに載った時点で、誰でも知っている文字列です。')}
              </p>
            </div>
          </section>

          {/* 2. What not to do */}
          <section className="kagero-section space-y-3 p-4">
            <h3 className="text-sm font-semibold text-[var(--kagero-text)]">
              {t('避けたい作り方')}
            </h3>
            <ul className="space-y-2.5">
              {avoid().map((item) => (
                <li key={item.title} className="flex items-start gap-3">
                  <Ban className="mt-0.5 h-4 w-4 shrink-0 text-[var(--kagero-warn)]" />
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-semibold text-[var(--kagero-text)]">{item.title}</p>
                    <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
                      {item.desc}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
              {t(
                '強度メーターは、自分で考えた文の予測しやすさまでは見抜けません。「非常に強い」と出ても、上のような作り方なら安全とは言えません。'
              )}
            </p>
          </section>

          {/* 3. Retention & operation */}
          <section className="kagero-section space-y-3 p-4">
            <h3 className="text-sm font-semibold text-[var(--kagero-text)]">
              {t('覚え方と扱い方のコツ')}
            </h3>
            <ul className="space-y-3">
              {tips().map(({ title, desc, Icon }) => (
                <li key={title} className="flex items-start gap-3">
                  <span className="kagero-icon-well shrink-0">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-sm font-semibold text-[var(--kagero-text)]">{title}</p>
                    <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">{desc}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* Footer CTA */}
        <div className="shrink-0 border-t border-[var(--kagero-border)]/60 px-5 pt-3 safe-bottom sm:px-6 sm:pb-5">
          <button type="button" onClick={onClose} className="kagero-btn-primary w-full">
            {t('マスターパスワードの入力に戻る')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
