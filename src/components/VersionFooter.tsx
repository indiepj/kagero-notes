import { t } from '@/i18n'
import { cn } from '@/lib/utils'

/** The last line of every page: which version is running, with a link to exactly that code */
export function VersionFooter({
  className,
  date = __APP_VERSION__.date,
  commit = __APP_VERSION__.commit
}: {
  className?: string
  date?: string
  commit?: string
}) {
  // The space at the foot of the page stays even where the version is not known
  return (
    <footer className={cn('shrink-0 text-center text-xs', className)}>
      {commit && (
        <a
          href={`https://github.com/indiepj/kagero-notes/tree/${commit}`}
          target="_blank"
          rel="noopener noreferrer"
          className="kagero-link inline-block py-1 tabular-nums text-[var(--kagero-muted)]"
        >
          {t('バージョン {0}（{1}）', date, commit.slice(0, 7))}
        </a>
      )}
    </footer>
  )
}
