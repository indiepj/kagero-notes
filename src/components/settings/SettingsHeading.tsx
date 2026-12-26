import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** The icon, title and explanation at the top of a section. "care" marks only the icon */
export function SettingsHeading({
  icon: Icon,
  title,
  tone,
  children
}: {
  icon: LucideIcon
  title: string
  tone?: 'care' | 'warn'
  children: ReactNode
}) {
  return (
    <div className="flex items-start gap-3">
      <span className={cn('kagero-icon-well', tone && 'kagero-icon-well-warn')}>
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0 space-y-1">
        <h3
          className={cn(
            'text-base font-semibold',
            tone === 'warn' ? 'text-[var(--kagero-warn)]' : 'text-[var(--kagero-text)]'
          )}
        >
          {title}
        </h3>
        {children}
      </div>
    </div>
  )
}
