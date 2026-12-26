import { Fragment } from 'react'
import { cn } from '@/lib/utils'

export function StepIndicator({ step, total }: { step: number; total: number }) {
  return (
    <div className="flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--kagero-border)] bg-[var(--kagero-surface)]/60 px-3 py-1 text-xs tabular-nums text-[var(--kagero-muted)]">
      <span className="mr-0.5">Step</span>
      {Array.from({ length: total }, (_, i) => i + 1).map((n) => (
        <Fragment key={n}>
          {n > 1 && <span className="opacity-60">/</span>}
          <span
            aria-current={n === step ? 'step' : undefined}
            className={cn(n === step && 'font-semibold text-[var(--kagero-accent)]')}
          >
            {`0${n}`}
          </span>
        </Fragment>
      ))}
    </div>
  )
}
