import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface IconButtonProps {
  icon: LucideIcon
  /** Read aloud, and shown when a mouse rests on the button */
  label: string
  shortcut?: string
  onClick: () => void
  disabled?: boolean
  className?: string
  children?: ReactNode
}

/** A 48px target with a 24px drawing: a margin of -12px puts the drawing on the edge of the text */
export function IconButton({
  icon: Icon,
  label,
  shortcut,
  onClick,
  disabled,
  className,
  children
}: IconButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={cn(
        'inline-flex h-12 min-w-12 shrink-0 items-center justify-center gap-1.5 rounded-sm disabled:opacity-40 active:bg-[var(--kagero-highlight)] pointer-fine:hover:bg-[var(--kagero-highlight)]',
        className
      )}
    >
      <Icon aria-hidden="true" className="h-6 w-6" strokeWidth={1.5} />
      {children}
    </button>
  )
}
