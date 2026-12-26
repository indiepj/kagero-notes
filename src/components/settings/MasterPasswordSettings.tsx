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
              '変えても、メモはそのまま使えます。以前のバックアップは、保存したときのマスターパスワードで開きます。マスターパスワードを人に知られたおそれがあるときは、下の「暗号鍵を作り直す」を使ってください。'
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
        <SettingsHeading icon={RotateCcwKey} title={t('暗号鍵を作り直す')} tone="care">
          <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
            {t(
              'マスターパスワードや緊急用リカバリーキーを、人に知られたおそれがあるときに使います。両方を変えるだけでは、メモを暗号化している暗号鍵は変わりません。暗号鍵を作り直すと、すべてのメモを暗号化し直すので、これから書く内容は、前のマスターパスワードや前の緊急用リカバリーキーでは読めなくなります。マスターパスワードと緊急用リカバリーキーも新しくします。'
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
