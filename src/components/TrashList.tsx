import { X } from 'lucide-react'
import { IconButton } from '@/components/IconButton'
import { t } from '@/i18n'
import type { DecryptedNote } from '@/lib/decryptedNote'
import { DAY_MS, TRASH_KEPT_DAYS } from '@/lib/trash'
import { describeTitle } from '@/lib/utils'

function daysLeft(deletedAt: string | null, now = Date.now()): string {
  const deleted = deletedAt ? new Date(deletedAt).getTime() : Number.NaN
  if (Number.isNaN(deleted)) return ''
  const left = Math.ceil((deleted + TRASH_KEPT_DAYS * DAY_MS - now) / DAY_MS)
  return left > 0 ? t('あと{0}日で消えます', left) : t('まもなく消えます')
}

interface TrashListProps {
  notes: DecryptedNote[]
  onClose: () => void
  onRestore: (noteId: string) => void
  onDelete: (note: DecryptedNote) => void
}

export function TrashList({ notes, onClose, onRestore, onDelete }: TrashListProps) {
  return (
    <section aria-label={t('ゴミ箱')} className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-[68px] shrink-0 items-center justify-between px-5 lg:px-6">
        <h1 className="kagero-title text-2xl">{t('ゴミ箱')}</h1>
        <IconButton icon={X} label={t('閉じる')} onClick={onClose} className="-mr-[17px]" />
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {notes.length === 0 ? (
          <p className="border-t border-[var(--kagero-text)] px-5 py-7 text-base font-semibold lg:px-6">
            {t('ゴミ箱は空です')}
          </p>
        ) : (
          <>
            <p className="border-b border-[var(--kagero-text)] px-5 pb-4 text-sm leading-relaxed lg:px-6">
              {t('ゴミ箱へ移してから30日たつと、自動で消えます。それまでは元に戻せます。')}
            </p>
            <ul>
              {notes.map((note) => (
                <li
                  key={note.id}
                  className="border-b border-[var(--kagero-line)] px-5 pt-3.5 pb-4 lg:px-6"
                >
                  <h2 className="kagero-title-sm text-xl leading-[30px] [overflow-wrap:anywhere]">
                    {describeTitle(note.title).name}
                  </h2>
                  <p className="mt-px mb-3 text-sm text-[var(--kagero-muted)]">
                    {daysLeft(note.deleted_at)}
                  </p>
                  <div className="kagero-actions">
                    <button
                      type="button"
                      onClick={() => onDelete(note)}
                      className="kagero-btn-caution"
                    >
                      {t('完全に消す')}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRestore(note.id)}
                      className="kagero-btn-primary"
                    >
                      {t('元に戻す')}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  )
}
