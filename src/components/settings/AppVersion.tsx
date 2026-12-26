import { t } from '@/i18n'

/** Which version is running, with a link to exactly that code */
export function AppVersion({ date, commit }: { date: string; commit: string }) {
  if (!commit) return null
  return (
    <a
      href={`https://github.com/indiepj/kagero-notes/tree/${commit}`}
      target="_blank"
      rel="noopener noreferrer"
      className="kagero-hit kagero-link mt-1 inline-block text-xs tabular-nums text-[var(--kagero-muted)]"
    >
      {t('バージョン {0}（{1}）', date, commit.slice(0, 7))}
    </a>
  )
}
