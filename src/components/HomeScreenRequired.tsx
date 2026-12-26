import { AlertTriangle, Plus, Share, Smartphone } from 'lucide-react'
import { t } from '@/i18n'

/**
 * Shown instead of the setup form on iPhone / iPad when Kagero is opened in a browser tab.
 * Vault creation and restore are intentionally unavailable here (see homeScreen.ts).
 */
export function HomeScreenRequired() {
  const steps = [
    {
      key: 'share',
      icon: Share,
      body: (
        <>
          {t(
            '共有ボタン（四角から矢印が出ているアイコン）をタップします。見当たらないときは「…」をタップしてから「共有」を選びます。'
          )}
        </>
      )
    },
    {
      key: 'add',
      icon: Plus,
      body: (
        <>
          {t(
            '「ホーム画面に追加」を選び、「追加」をタップします。一覧にないときは、下へスクロールすると出てきます。'
          )}
        </>
      )
    },
    {
      key: 'reopen',
      icon: Smartphone,
      body: (
        <>
          {t('ホーム画面に増えた')}
          <strong className="text-[var(--kagero-text)]">Kagero</strong>
          {t('のアイコンから開き直してください。そこから初期設定を始められます。')}
        </>
      )
    }
  ]

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h2 className="kagero-title-sm text-xl leading-snug text-[var(--kagero-text)]">
          {t('まずホーム画面に追加してください')}
        </h2>
        <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
          {t('iPhoneとiPadでは、ホーム画面に追加したKageroでだけ初期設定ができます。')}
        </p>
      </div>

      <div role="note" className="kagero-notice-caution flex gap-3 p-3.5 text-sm leading-relaxed">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--kagero-warn)]" />
        <p>
          {t('ブラウザで開いたまま使うと、しばらくKageroを開かなかったときに、')}
          <strong className="text-[var(--kagero-warn)]">
            {t('メモがブラウザに自動で消される')}
          </strong>
          {t(
            'ことがあります。また、ブラウザで作ったメモは、あとからホーム画面に追加したKageroからは見えません。'
          )}
        </p>
      </div>

      <ol className="space-y-3">
        {steps.map((step, idx) => (
          <li key={step.key} className="flex items-start gap-3">
            <span className="kagero-icon-well">
              <step.icon className="h-4 w-4" />
            </span>
            <div className="min-w-0 pt-0.5">
              <p className="text-xs tabular-nums text-[var(--kagero-accent)]">
                {String(idx + 1).padStart(2, '0')}
              </p>
              <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <p className="border-t border-[var(--kagero-border)] pt-4 text-center text-sm leading-relaxed text-[var(--kagero-muted)]">
        {t('LINEなどのアプリの中で開いている場合は、先にSafariで開き直してください。')}
      </p>
    </div>
  )
}
