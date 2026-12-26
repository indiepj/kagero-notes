import { Eye, EyeOff } from 'lucide-react'
import { type InputHTMLAttributes, useEffect, useRef, useState } from 'react'
import { getLanguage, t } from '@/i18n'
import { onLookedAway } from '@/lib/screenCovered'
import { cn } from '@/lib/utils'
import { IconButton } from './IconButton'

interface PasswordInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> {
  /** What is asked for. Read aloud, also as part of the name of the eye */
  label: string
  value: string
  onChange: (value: string) => void
  /** Only where something else on the screen depends on it */
  shown?: boolean
  onShownChange?: (shown: boolean) => void
}

/**
 * Every field for a password. type="password" keeps Japanese input and the learning of keyboards
 * out of it, so it is never replaced by hiding the characters with CSS. Shown only by the eye, and
 * hidden again when the form is sent, the field is emptied, or someone may have walked away.
 */
export function PasswordInput({
  label,
  value,
  onChange,
  shown: shownOutside,
  onShownChange,
  className,
  ...rest
}: PasswordInputProps) {
  const [shownHere, setShownHere] = useState(false)
  const shown = shownOutside ?? shownHere
  const inputRef = useRef<HTMLInputElement>(null)

  const setShownRef = useRef<(shown: boolean) => void>(setShownHere)
  setShownRef.current = onShownChange ?? setShownHere

  const empty = value === ''
  useEffect(() => {
    if (empty) setShownRef.current(false)
  }, [empty])

  useEffect(() => {
    if (!shown) return
    const hide = () => setShownRef.current(false)
    const form = inputRef.current?.form
    form?.addEventListener('submit', hide)
    const stopWatching = onLookedAway(hide)
    return () => {
      form?.removeEventListener('submit', hide)
      stopWatching()
    }
  }, [shown])

  const name = getLanguage() === 'en' ? label.charAt(0).toLowerCase() + label.slice(1) : label
  return (
    <div className="relative">
      <input
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label={label}
        {...rest}
        ref={inputRef}
        type={shown ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn('vault-input w-full py-2.5 pr-12 pl-3.5 text-base', className)}
      />
      <IconButton
        icon={shown ? EyeOff : Eye}
        label={shown ? t('{0}を隠す', name) : t('{0}を表示', name)}
        onClick={() => setShownRef.current(!shown)}
        className="absolute top-1/2 right-0 -translate-y-1/2"
      />
    </div>
  )
}
