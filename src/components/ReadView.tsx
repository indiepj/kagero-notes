import { type MouseEvent, useEffect, useMemo, useRef } from 'react'
import { useToast } from '@/context/ToastContext'
import { t, useLanguage } from '@/i18n'
import { copyText } from '@/lib/copyText'
import { incrementMarkdownCounter, renderReadView, toggleMarkdownCheckbox } from '@/lib/markdown'
import { cn } from '@/lib/utils'

interface ReadViewProps {
  content: string
  /** Called with the new source when a checkbox or counter is pressed. Omit for read-only text */
  onChange?: (update: (source: string) => string) => void
  className?: string
}

const HIDDEN = '<span class="kagero-hidden"></span>'
const COPIED_MS = 1200

/** A note as text, with every backtick value hidden until asked for */
export function ReadView({ content, onChange, className }: ReadViewProps) {
  const { showSuccess, showError } = useToast()
  const language = useLanguage()
  const { html, secrets } = useMemo(() => renderReadView(content, language), [content, language])
  const copiedTimer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(copiedTimer.current), [])

  const copy = async (box: HTMLElement, index: number) => {
    const secret = secrets[index]
    if (!secret) return
    try {
      await copyText(secret.value)
    } catch {
      showError(t('コピーできませんでした'))
      return
    }
    window.clearTimeout(copiedTimer.current)
    for (const el of document.querySelectorAll('.secret-copied')) {
      el.classList.remove('secret-copied')
    }
    box.classList.add('secret-copied')
    copiedTimer.current = window.setTimeout(() => box.classList.remove('secret-copied'), COPIED_MS)
    // Names what was copied, never the value itself
    showSuccess(secret.label ? t('{0}をコピーしました', secret.label) : t('コピーしました'))
  }

  const toggleLook = (box: HTMLElement, button: Element, index: number) => {
    const secret = secrets[index]
    const slot = box.querySelector('.secret-value')
    if (!secret || !slot) return
    const show = slot.querySelector('.kagero-hidden') !== null
    if (show) slot.textContent = secret.value
    else slot.innerHTML = HIDDEN
    button.classList.toggle('secret-shown', show)
    button.setAttribute(
      'aria-label',
      t('{0}を{1}', secret.label || t('伏せた文字'), show ? t('隠す') : t('見る'))
    )
  }

  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement
    const root = event.currentTarget

    const box = target.closest<HTMLElement>('.secret')
    if (box) {
      event.preventDefault()
      const index = Number(box.dataset.secret)
      const look = target.closest('.secret-look')
      if (look) toggleLook(box, look, index)
      else void copy(box, index)
      return
    }
    if (target.closest('a')) return

    const taskItem = target.closest('.task-list-item')
    if (taskItem) {
      // The box follows the note's text, not the browser's own toggle
      event.preventDefault()
      const index = Array.from(root.querySelectorAll('.task-list-item')).indexOf(taskItem)
      if (index !== -1) onChange?.((source) => toggleMarkdownCheckbox(source, index))
      return
    }

    if (target.classList.contains('interactive-counter')) {
      const index = Array.from(root.querySelectorAll('.interactive-counter')).indexOf(target)
      if (index !== -1) onChange?.((source) => incrementMarkdownCounter(source, index))
    }
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Event delegation; the controls inside are native buttons, links and checkboxes
    // biome-ignore lint/a11y/useKeyWithClickEvents: Event delegation; the controls inside handle the keyboard natively
    <div
      onClick={handleClick}
      className={cn('kagero-prose', className)}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: Output is sanitized by DOMPurify in renderReadView()
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
