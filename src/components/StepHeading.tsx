import { ArrowLeft } from 'lucide-react'
import { t } from '@/i18n'
import { IconButton } from './IconButton'

interface StepHeadingProps {
  title: string
  /** Its place in a sequence. Leave it out where there is no sequence */
  step?: 1 | 2 | 3
  onBack?: () => void
  /** Where the arrow leads, for a screen reader and the tooltip */
  backLabel?: string
}

/** The arrow back, as in a note, then the title of a card before the notes are opened */
export function StepHeading({ title, step, onBack, backLabel = t('戻る') }: StepHeadingProps) {
  return (
    <>
      {onBack && (
        <IconButton icon={ArrowLeft} label={backLabel} onClick={onBack} className="-mt-3 -ml-3" />
      )}
      {/* A second line of the title starts under the title, not under the number */}
      <h2 className="kagero-title-sm flex text-xl leading-snug text-[var(--kagero-text)]">
        {step && <span className="shrink-0 whitespace-pre">{`0${step}. `}</span>}
        <span className="min-w-0">{title}</span>
      </h2>
    </>
  )
}
