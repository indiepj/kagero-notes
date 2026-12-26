import { KeyRound, RotateCcwKey } from 'lucide-react'
import { t } from '@/i18n'
import { SettingsHeading } from './SettingsHeading'

export type SettingsFlow = 'password' | 'rekey'

/** Only the two ways in. What follows takes over the window: see SettingsSteps */
export function MasterPasswordSettings({ onStart }: { onStart: (flow: SettingsFlow) => void }) {
  return (
    <>
      <section className="kagero-section space-y-4 p-4">
        <SettingsHeading icon={KeyRound} title={t('マスターパスワードを変える')}>
          <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
            {t(
              '変えても、メモはそのまま使えます。以前に保存したバックアップは、そのときのマスターパスワードで開きます。人に知られたおそれがあるときは、下の「緊急用リカバリーキーと一緒に作り直す」を使ってください。'
            )}
          </p>
        </SettingsHeading>
        <button
          type="button"
          onClick={() => onStart('password')}
          className="kagero-btn-ghost kagero-action"
        >
          {t('変更を始める')}
        </button>
      </section>
      <section className="kagero-section space-y-4 p-4">
        <SettingsHeading
          icon={RotateCcwKey}
          title={t('緊急用リカバリーキーと一緒に作り直す')}
          tone="care"
        >
          <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
            {t(
              'マスターパスワードやリカバリーキーを、人に知られたおそれがあるときに使います。新しい鍵ですべてのメモを暗号化し直すので、これから書く内容は、前のパスワードやキーでは読めません。'
            )}
          </p>
        </SettingsHeading>
        <button
          type="button"
          onClick={() => onStart('rekey')}
          className="kagero-btn-ghost kagero-action"
        >
          {t('作り直しを始める')}
        </button>
      </section>
    </>
  )
}
