import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { t } from '@/i18n'
import {
  install,
  maySuggestInstall,
  rememberSuggested,
  stopSuggesting,
  useCanInstall
} from '@/lib/installPrompt'
import { IconButton } from './IconButton'

/** One quiet line above the notes. Closing it is for good */
export function InstallSuggestion({ firstNoteAt }: { firstNoteAt: string | undefined }) {
  const canInstall = useCanInstall()
  const [allowed, setAllowed] = useState(() => maySuggestInstall(firstNoteAt))
  const shown = canInstall && allowed

  useEffect(() => {
    if (shown) rememberSuggested()
  }, [shown])

  if (!shown) return null
  return (
    <div className="flex items-center gap-3 border-b border-[var(--kagero-border)] py-2 pr-2 pl-5 text-sm lg:pl-6">
      <p className="min-w-0 flex-1 leading-relaxed text-[var(--kagero-muted)]">
        {t('インストールすると、アイコンからすぐ開けます。')}
      </p>
      <button
        type="button"
        onClick={() => void install()}
        className="kagero-link min-h-11 shrink-0"
      >
        {t('インストール')}
      </button>
      <IconButton
        icon={X}
        label={t('この案内を今後出さない')}
        onClick={() => {
          stopSuggesting()
          setAllowed(false)
        }}
        className="-ml-2"
      />
    </div>
  )
}
