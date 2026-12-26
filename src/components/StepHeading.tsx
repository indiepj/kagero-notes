import { ArrowLeft } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { t } from '@/i18n'
import { IconButton } from './IconButton'

interface StepHeadingProps {
  title: string
  /** Its place in a sequence. Leave it out where there is no sequence */
  step?: number
  onBack?: () => void
  /** Where the arrow leads, for a screen reader and the tooltip */
  backLabel?: string
}

/** The arrow back, as in a note, then the title of one screen of a sequence */
export function StepHeading({ title, step, onBack, backLabel = t('戻る') }: StepHeadingProps) {
  const headingRef = useRef<HTMLHeadingElement>(null)

  // The button that leads here is at the bottom of a longer screen. Without this, the next one
  // would open somewhere in its middle, and a screen reader would not say that anything changed
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new title is a new screen
  useEffect(() => {
    const heading = headingRef.current
    const scroller = heading?.closest('[data-step-scroller]') ?? window
    scroller.scrollTo(0, 0)
    heading?.focus({ preventScroll: true })
  }, [title])

  return (
    <>
      {onBack && (
        <IconButton icon={ArrowLeft} label={backLabel} onClick={onBack} className="-mt-3 -ml-3" />
      )}
      {/* A second line of the title starts under the title, not under the number */}
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="kagero-title-sm flex text-xl leading-snug text-[var(--kagero-text)] outline-none"
      >
        {step && <span className="shrink-0 whitespace-pre">{`0${step}. `}</span>}
        <span className="min-w-0">{title}</span>
      </h2>
    </>
  )
}
