import { Check, Copy, RefreshCw, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useToast } from '@/context/ToastContext'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { useModalBackHandler } from '@/hooks/useModalBackHandler'
import { t } from '@/i18n'
import { copyText } from '@/lib/copyText'
import { generateSecurePassword, type PasswordGeneratorOptions } from '@/lib/utils'
import { IconButton } from './IconButton'

interface PasswordGeneratorModalProps {
  open: boolean
  onClose: () => void
  onInsert: (password: string) => void
}

export function PasswordGeneratorModal({ open, onClose, onInsert }: PasswordGeneratorModalProps) {
  const { showSuccess, showError } = useToast()
  const [options, setOptions] = useState<PasswordGeneratorOptions>({
    length: 20,
    uppercase: true,
    lowercase: true,
    numbers: true,
    symbols: true
  })
  const [generated, setGenerated] = useState('')
  const [copied, setCopied] = useState(false)

  const hasAnyPool = options.uppercase || options.lowercase || options.numbers || options.symbols

  const dialogRef = useRef<HTMLDivElement>(null)
  useModalBackHandler(open, 'password-generator', onClose)
  useFocusTrap(dialogRef, open)

  // Capture phase + stopPropagation: Escape closes only this dialog, not the editor below
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, onClose])

  useEffect(() => {
    if (open && hasAnyPool) {
      setGenerated(generateSecurePassword(options))
      setCopied(false)
    }
  }, [open, options, hasAnyPool])

  if (!open) return null

  const handleRegenerate = () => {
    if (!hasAnyPool) return
    setGenerated(generateSecurePassword(options))
    setCopied(false)
  }

  const handleCopy = async () => {
    if (!generated) return
    try {
      await copyText(generated)
      setCopied(true)
      showSuccess(t('パスワードをコピーしました'))
    } catch {
      showError(t('コピーできませんでした'))
    }
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Backdrop dismiss; Escape key is handled on window
    // biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop dismiss; Escape key is handled on window
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--kagero-text)]/60 p-4"
      onClick={onClose}
    >
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Stops click propagation to backdrop */}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('パスワードを作る')}
        onClick={(e) => e.stopPropagation()}
        className="vault-panel w-full max-w-md rounded-3xl p-6 space-y-5"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="kagero-title-sm text-xl leading-snug text-[var(--kagero-text)]">
              {t('パスワードを作る')}
            </h2>
            <p className="text-sm text-[var(--kagero-muted)]">
              {t('でたらめな文字の並びを作ります')}
            </p>
          </div>
          <IconButton icon={X} label={t('閉じる')} onClick={onClose} className="-mr-3 shrink-0" />
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-[var(--kagero-accent)]/30 bg-[var(--kagero-bg)] p-3.5">
          {generated ? (
            <code className="flex-1 font-mono text-sm text-[var(--kagero-accent)] break-all select-all">
              {generated}
            </code>
          ) : (
            <span className="flex-1 text-sm">{t('使う文字を1つ以上選んでください。')}</span>
          )}
          <div className="-my-2 -mr-2 flex shrink-0">
            <IconButton
              icon={RefreshCw}
              label={t('作り直す')}
              onClick={handleRegenerate}
              disabled={!hasAnyPool}
            />
            <IconButton
              icon={copied ? Check : Copy}
              label={t('コピー')}
              onClick={handleCopy}
              disabled={!generated}
            />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex justify-between text-sm text-[var(--kagero-muted)]">
            <span>{t('文字数')}</span>
            <span className="font-semibold text-[var(--kagero-accent)] tabular-nums">
              {options.length}
            </span>
          </div>
          <input
            type="range"
            min={8}
            max={64}
            value={options.length}
            onChange={(e) => setOptions((prev) => ({ ...prev, length: Number(e.target.value) }))}
            aria-label={t('文字数')}
            className="w-full accent-[var(--kagero-accent)]"
          />
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-sm text-[var(--kagero-text)]">
          {(
            [
              ['uppercase', t('大文字 (A-Z)')],
              ['lowercase', t('小文字 (a-z)')],
              ['numbers', t('数字 (0-9)')],
              ['symbols', t('記号 (!@#$...)')]
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--kagero-border)] bg-[var(--kagero-bg)]/50 px-3 py-2.5 transition-colors hover:border-[var(--kagero-border-strong)]"
            >
              <input
                type="checkbox"
                checked={options[key]}
                onChange={(e) => setOptions((prev) => ({ ...prev, [key]: e.target.checked }))}
                className="accent-[var(--kagero-accent)]"
              />
              <span className="text-sm">{label}</span>
            </label>
          ))}
        </div>

        <button
          type="button"
          disabled={!generated}
          onClick={() => {
            onInsert(generated)
            onClose()
          }}
          className="kagero-btn-primary w-full"
        >
          {t('メモに入れる')}
        </button>
      </div>
    </div>
  )
}
