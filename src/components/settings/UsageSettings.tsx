import { ChartNoAxesColumn } from 'lucide-react'
import { useState } from 'react'
import { t } from '@/i18n'
import { isUsageCounted, setUsageCounted } from '@/lib/usage'
import { PrivacyLink } from '../PrivacyLink'
import { SettingsHeading } from './SettingsHeading'

export function UsageSettings() {
  const [on, setOn] = useState(isUsageCounted)
  return (
    <section className="kagero-section space-y-3 p-4">
      <SettingsHeading icon={ChartNoAxesColumn} title={t('利用数')}>
        <p className="text-sm leading-relaxed text-[var(--kagero-muted)]">
          {t(
            '開いた回数、使われた端末の数、Google Driveにつないでいる端末の数を集めます。残すのは日ごとの合計だけで、どの端末かは分かりません。メモの中身や件数は送りません。'
          )}
        </p>
        <PrivacyLink />
      </SettingsHeading>
      <label className="flex min-h-12 cursor-pointer items-center gap-3 text-base">
        <input
          type="checkbox"
          checked={on}
          onChange={(e) => {
            setUsageCounted(e.target.checked)
            setOn(e.target.checked)
          }}
          className="h-4 w-4 shrink-0 accent-[var(--kagero-accent)]"
        />
        <span>{t('利用数を送る')}</span>
      </label>
    </section>
  )
}
