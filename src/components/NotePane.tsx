import { ArrowLeft, Pencil, Trash2 } from 'lucide-react'
import {
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState
} from 'react'
import { IconButton } from '@/components/IconButton'
import { useConfirm } from '@/context/ConfirmContext'
import { useToast } from '@/context/ToastContext'
import { type DecryptedNote, type DecryptedRevision, useVault } from '@/context/VaultContext'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { useModalBackHandler } from '@/hooks/useModalBackHandler'
import { useVisualViewportFrame } from '@/hooks/useVisualViewportFrame'
import { t } from '@/i18n'
import { onBeforeUpdate } from '@/lib/beforeUpdate'
import { cn, describeTitle, formatDateTime } from '@/lib/utils'
import { PasswordGeneratorModal } from './PasswordGeneratorModal'
import { ReadView } from './ReadView'
import { VersionFooter } from './VersionFooter'

export interface NotePaneHandle {
  /** Store what is typed. False when it could not be stored: keep the note open */
  flush: () => Promise<boolean>
}

interface NotePaneProps {
  /** The stored note, or null while a new one is being written */
  note: DecryptedNote | null
  /** 'screen' covers the phone; 'side' sits beside the list on a wide window */
  layout: 'screen' | 'side'
  /** False while another dialog is open over it, so that shortcuts reach only that dialog */
  active?: boolean
  onClose: () => void
  onSaved: (noteId: string) => void
  ref?: Ref<NotePaneHandle>
}

const AUTO_SAVE_MS = 2500
// Typing without a pause keeps restarting the wait above, so nothing stays unsaved longer than this
const AUTO_SAVE_AT_LATEST_MS = 10_000
const LOGIN_LINES = '- **ID**: ``\n- **Pass**: ``\n'

/**
 * One note, read or written. Both states share one frame: the title, the first line of the text
 * and the bar at the bottom stay where they are when switching.
 *
 * Mount it with a new `key` for each note that is opened; it never switches notes by itself.
 */
export function NotePane({ note, layout, active = true, onClose, onSaved, ref }: NotePaneProps) {
  const {
    saveNote,
    softDeleteNote,
    permanentlyDeleteNote,
    loadNoteRevisions,
    restoreFromRevision
  } = useVault()
  const { showSuccess, showError } = useToast()
  const confirm = useConfirm()

  // A new note's id is fixed from the start, so overlapping saves never create two notes
  const [noteId] = useState(() => note?.id ?? crypto.randomUUID())
  const [mode, setMode] = useState<'read' | 'write' | 'history'>(note ? 'read' : 'write')
  const [title, setTitle] = useState(note?.title ?? '')
  const [content, setContent] = useState(note?.content ?? '')
  const [stored, setStored] = useState({ title: note?.title ?? '', content: note?.content ?? '' })
  const [saveFailed, setSaveFailed] = useState(false)
  const [showPwGen, setShowPwGen] = useState(false)
  const [revisions, setRevisions] = useState<DecryptedRevision[]>([])

  const dialogRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const selectionRef = useRef({ start: 0, end: 0 })

  const screen = layout === 'screen'
  const viewportFrame = useVisualViewportFrame(screen)
  useFocusTrap(dialogRef, screen && !showPwGen)

  const isDirty = title !== stored.title || content !== stored.content
  const hasText = Boolean(title.trim() || content)

  // The newest values for code that runs later: queued saves, shortcuts, closing
  const live = useRef({ title, content, isDirty, note })
  live.current = { title, content, isDirty, note }

  // What auto-save last stored in this writing session. While the stored note still equals it,
  // the stored version is only an intermediate draft, so overwriting it needs no history entry.
  // Anything else (the version from before the edit, an explicit save, a synced update) does.
  const lastDraftRef = useRef<{ title: string; content: string } | null>(null)
  const isOwnDraft = useCallback((): boolean => {
    const last = lastDraftRef.current
    const current = live.current.note
    return Boolean(
      last && current && last.title === current.title && last.content === current.content
    )
  }, [])

  // Saves run one at a time: a slow auto-save must not land after, and undo, a later save
  const saveQueueRef = useRef<Promise<unknown>>(Promise.resolve())
  const store = useCallback(
    (keepHistory: boolean): Promise<void> => {
      const { title: typedTitle, content: typedContent } = live.current
      const run = async () => {
        const saved = await saveNote({
          id: noteId,
          title: typedTitle.trim(),
          content: typedContent,
          skipSnapshot: !keepHistory && isOwnDraft()
        })
        lastDraftRef.current = keepHistory ? null : { title: saved.title, content: saved.content }
        // The untrimmed title, so a trailing space does not count as another change
        setStored({ title: typedTitle, content: typedContent })
        setSaveFailed(false)
        onSaved(saved.id)
      }
      const result = saveQueueRef.current.then(run)
      saveQueueRef.current = result.catch(() => {})
      return result
    },
    [isOwnDraft, noteId, onSaved, saveNote]
  )

  const flush = useCallback(async (): Promise<boolean> => {
    // An auto-save under way may already be storing exactly this text
    const last = await saveQueueRef.current.then(() => lastDraftRef.current)
    const now = live.current
    const alreadyStored =
      last !== null && last.title === now.title.trim() && last.content === now.content
    const blankNew = !now.note && !now.title.trim() && !now.content
    if (!now.isDirty || alreadyStored || blankNew) return true
    try {
      await store(false)
      return true
    } catch (err) {
      setSaveFailed(true)
      showError(t('保存できませんでした'), err instanceof Error ? err.message : undefined)
      return false
    }
  }, [showError, store])

  useImperativeHandle(ref, () => ({ flush }), [flush])

  // The same note was updated elsewhere (background sync, a restored version). Refresh the
  // fields only when there are no unsaved edits, so typing is never discarded.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reacts to stored title/content changes of the open note
  useEffect(() => {
    if (!note || live.current.isDirty || isOwnDraft()) return
    setTitle(note.title)
    setContent(note.content)
    setStored({ title: note.title, content: note.content })
  }, [note?.title, note?.content])

  // Debounced encrypted auto-save (never stores plaintext in localStorage)
  const unsavedSinceRef = useRef<number | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: every keystroke restarts the wait
  useEffect(() => {
    if (!isDirty || !hasText) {
      unsavedSinceRef.current = null
      return
    }
    const now = Date.now()
    unsavedSinceRef.current ??= now
    const latest = Math.max(0, unsavedSinceRef.current + AUTO_SAVE_AT_LATEST_MS - now)
    const timer = window.setTimeout(
      () => {
        unsavedSinceRef.current = null
        store(false).catch(() => setSaveFailed(true))
      },
      Math.min(AUTO_SAVE_MS, latest)
    )
    return () => window.clearTimeout(timer)
  }, [content, hasText, isDirty, store, title])

  // Phones may drop a hidden app without another event, so do not wait for the timer then
  useEffect(() => {
    if (!isDirty) return
    const onHide = () => {
      if (document.visibilityState === 'hidden') void flush()
    }
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    document.addEventListener('visibilitychange', onHide)
    const offBeforeUpdate = onBeforeUpdate(flush)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      offBeforeUpdate()
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [flush, isDirty])

  const handleClose = useCallback(async () => {
    if (await flush()) onClose()
  }, [flush, onClose])

  const startWriting = useCallback(() => {
    if (live.current.note?.decryptionError) return
    setMode('write')
    if (!screen) window.requestAnimationFrame(() => bodyRef.current?.focus())
  }, [screen])

  const finishWriting = useCallback(async () => {
    if (!(await flush())) return
    const now = live.current
    if (!now.note && !now.title.trim() && !now.content) {
      onClose()
      return
    }
    // The finished text is a version of its own: the next edit keeps it in the history
    lastDraftRef.current = null
    setMode('read')
  }, [flush, onClose])

  // Browser back and the phone's back swipe
  useModalBackHandler(screen, 'note', () => {
    if (mode === 'history') setMode('read')
    else void handleClose()
  })

  useEffect(() => {
    if (!active || showPwGen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (mode === 'history') setMode('read')
        else if (screen) void handleClose()
        else if (mode === 'write') void finishWriting()
        else return
        e.preventDefault()
        return
      }
      const mod = e.metaKey || e.ctrlKey
      if (!mod || e.shiftKey || e.altKey) return

      const key = e.key.toLowerCase()
      if (key === 's') {
        e.preventDefault()
        if (!live.current.isDirty || !hasText) return
        store(true)
          .then(() => showSuccess(t('保存しました')))
          .catch((err) => {
            setSaveFailed(true)
            showError(t('保存できませんでした'), err instanceof Error ? err.message : undefined)
          })
      } else if (key === 'p') {
        e.preventDefault()
        if (mode === 'write') void finishWriting()
        else startWriting()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    active,
    finishWriting,
    handleClose,
    hasText,
    mode,
    screen,
    showError,
    showPwGen,
    showSuccess,
    startWriting,
    store
  ])

  // --- Tools under the text while writing ---

  const replaceSelection = (text: string, selectFrom: number, selectTo = selectFrom) => {
    const { start, end } = selectionRef.current
    setContent(content.slice(0, start) + text + content.slice(end))
    window.requestAnimationFrame(() => {
      const el = bodyRef.current
      if (!el) return
      el.focus()
      el.setSelectionRange(start + selectFrom, start + selectTo)
      selectionRef.current = { start: start + selectFrom, end: start + selectTo }
    })
  }

  const hideSelection = () => {
    const { start, end } = selectionRef.current
    const selected = content.slice(start, end)
    if (!selected) {
      replaceSelection('``', 1)
      return
    }
    // A hidden value lives on one line, so each selected line becomes its own
    const wrapped = selected
      .split('\n')
      .map((line) =>
        line.trim() && !line.includes('`') ? line.replace(/\S(.*\S)?/, '`$&`') : line
      )
      .join('\n')
    replaceSelection(wrapped, wrapped.length)
  }

  const insertPassword = (password: string) => {
    const { start, end } = selectionRef.current
    const insideTicks = content[start - 1] === '`' && content[end] === '`'
    const text = insideTicks ? password : `\`${password}\``
    replaceSelection(text, text.length)
  }

  const insertLoginLines = () => {
    const { start } = selectionRef.current
    const gap = start > 0 && content[start - 1] !== '\n' ? '\n' : ''
    // The cursor lands between the backticks of the ID line
    replaceSelection(gap + LOGIN_LINES, gap.length + '- **ID**: `'.length)
  }

  // --- Bar under the text while reading ---

  const reading = mode !== 'write'
  // Read ahead, so that the way to the history is offered only when there is one
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new version of the note may add to its history
  useEffect(() => {
    if (!reading) return
    let active = true
    void loadNoteRevisions(noteId).then((found) => {
      if (active) setRevisions(found)
    })
    return () => {
      active = false
    }
  }, [loadNoteRevisions, reading, note?.updated_at, noteId])

  const openHistory = async () => {
    if (!(await flush())) return
    setMode('history')
  }

  const handleRestore = async (rev: DecryptedRevision) => {
    const ok = await confirm({
      title: t('この内容に戻しますか'),
      description: t(
        '{0} の内容に戻します。今の内容も「書き直す前の内容」に残ります。',
        formatDateTime(rev.saved_at)
      ),
      confirmLabel: t('戻す'),
      cancelLabel: t('戻さない')
    })
    if (!ok) return
    const restored = await restoreFromRevision(noteId, rev.payload)
    lastDraftRef.current = null
    setTitle(restored.title)
    setContent(restored.content)
    setStored({ title: restored.title, content: restored.content })
    setMode('read')
    showSuccess(t('内容を戻しました'))
  }

  /** One that cannot be read cannot be encrypted again as thrown away, so it can only go for good */
  const handleDeleteUnreadable = async (id: string) => {
    const ok = await confirm({
      title: t('完全に消しますか'),
      description: t(
        '開けないメモなので、ゴミ箱へは移せません。消すと元に戻せず、Google Driveからも消えます。ほかの端末で開けるかを、先に確かめてください。'
      ),
      confirmLabel: t('完全に消す'),
      cancelLabel: t('消さない'),
      tone: 'caution'
    })
    if (!ok) return
    try {
      await permanentlyDeleteNote(id)
      showSuccess(t('完全に消しました'))
      onClose()
    } catch (err) {
      showError(t('完全に消せませんでした'), err instanceof Error ? err.message : undefined)
    }
  }

  const handleDelete = async () => {
    if (note?.decryptionError) return await handleDeleteUnreadable(note.id)
    const ok = await confirm({
      title: t('ゴミ箱へ移しますか'),
      description: t(
        '「{0}」をゴミ箱へ移します。30日間は元に戻せます。',
        describeTitle(title).name
      ),
      confirmLabel: t('ゴミ箱へ移す'),
      cancelLabel: t('移さない')
    })
    if (!ok || !(await flush())) return
    await softDeleteNote(noteId)
    showSuccess(t('ゴミ箱へ移しました'))
    onClose()
  }

  const writing = mode === 'write'
  const { name, conflict } = describeTitle(title)
  const status = saveFailed
    ? t('保存できませんでした')
    : isDirty && hasText
      ? t('保存しています…')
      : note
        ? t('保存済み')
        : ''

  const inset = screen ? 'px-5' : 'w-full max-w-[788px] px-8 lg:px-16'
  const titleText = screen
    ? 'kagero-title text-2xl leading-[46px]'
    : 'kagero-title text-3xl leading-[58px]'
  const bodyText = screen ? 'text-base leading-[32px]' : 'text-lg leading-[34px]'

  const frame = (children: ReactNode) =>
    screen ? (
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t('メモ')}
        // Fit the visible area: above the keyboard, and shifted down by however far iOS has
        // scrolled to reveal the focused field
        style={
          viewportFrame
            ? {
                height: viewportFrame.height,
                transform: `translateY(${viewportFrame.offsetTop}px)`
              }
            : undefined
        }
        className="safe-top fixed inset-x-0 top-0 z-40 flex h-dvh flex-col bg-[var(--kagero-surface)]"
      >
        {children}
        {/* While writing, the keyboard leaves no room to spare */}
        {!writing && <VersionFooter className="safe-bottom" />}
      </div>
    ) : (
      <section
        aria-label={t('メモ')}
        className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-[var(--kagero-surface)]"
      >
        {children}
      </section>
    )

  if (mode === 'history') {
    return frame(
      <>
        <header className={cn('flex h-[60px] shrink-0 items-center lg:h-[84px]', inset)}>
          <IconButton
            icon={ArrowLeft}
            label={t('メモに戻る')}
            onClick={() => setMode('read')}
            className="-ml-[17px]"
          />
        </header>
        <div className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain pb-8', inset)}>
          <h2 className={cn('border-b border-[var(--kagero-text)] pt-1 pb-3.5', titleText)}>
            {t('書き直す前の内容')}
          </h2>
          <p className="border-b border-[var(--kagero-line)] py-4 text-sm leading-relaxed text-[var(--kagero-muted)]">
            {t(
              '書き直すたびに、直す前の内容をこの端末に残します。20回分を超えると、古いものから消えます。'
            )}
          </p>
          {revisions.map((rev) => (
            <details key={rev.rev_id} className="border-b border-[var(--kagero-line)]">
              <summary className="cursor-pointer py-4 text-base">
                <span className="font-semibold tabular-nums">
                  {t('{0} まで', formatDateTime(rev.saved_at))}
                </span>
                <span className="kagero-serif mt-0.5 block text-[var(--kagero-muted)]">
                  {describeTitle(rev.payload.title).name}
                </span>
              </summary>
              <ReadView content={rev.payload.content} className="text-base leading-[32px]" />
              <button
                type="button"
                onClick={() => void handleRestore(rev)}
                className="kagero-btn-ghost kagero-action mt-2 mb-5"
              >
                {t('この内容に戻す')}
              </button>
            </details>
          ))}
        </div>
      </>
    )
  }

  return frame(
    <>
      <header
        className={cn(
          'flex shrink-0 items-center justify-between gap-4',
          screen ? 'h-[60px]' : 'h-[84px]',
          inset
        )}
      >
        {screen && (
          <IconButton
            icon={ArrowLeft}
            label={t('一覧に戻る')}
            onClick={() => void handleClose()}
            className="-ml-[17px]"
          />
        )}
        <span
          role="status"
          className={cn(
            'text-sm',
            screen && 'flex-1 text-right',
            saveFailed ? 'font-semibold text-[var(--kagero-warn)]' : 'text-[var(--kagero-muted)]'
          )}
        >
          {writing || saveFailed ? status : ''}
        </span>
        {writing ? (
          <button
            type="button"
            onClick={() => void finishWriting()}
            className="kagero-link h-12 shrink-0"
          >
            {t('書き終える')}
          </button>
        ) : (
          !note?.decryptionError && (
            <IconButton
              icon={Pencil}
              label={t('書き直す')}
              onClick={startWriting}
              className="-mr-3"
            />
          )
        )}
      </header>

      <div className={cn('flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain', inset)}>
        <div
          className={cn(
            'relative shrink-0 border-b border-[var(--kagero-text)] pt-1 pb-3.5',
            titleText
          )}
        >
          {writing ? (
            <>
              {/* Sizes the field to a title of any length, wrapped as it is when read */}
              <div
                aria-hidden="true"
                className="invisible min-h-[1lh] whitespace-pre-wrap [overflow-wrap:anywhere]"
              >
                {title}
              </div>
              <textarea
                rows={1}
                aria-label={t('題名')}
                placeholder={t('題名')}
                value={title}
                // biome-ignore lint/a11y/noAutofocus: A new note starts at its title
                autoFocus={!note && !title}
                // Some browsers send what they check the spelling of to Google or Microsoft
                spellCheck={false}
                onChange={(e) => {
                  setTitle(e.target.value.replace(/\n/g, ''))
                  if (e.target.value.includes('\n')) bodyRef.current?.focus()
                }}
                className="kagero-big absolute inset-x-0 top-1 h-[calc(100%-18px)] w-full resize-none overflow-hidden bg-transparent outline-none [overflow-wrap:anywhere] placeholder:text-[var(--kagero-muted)]"
              />
            </>
          ) : (
            <h2 className="[overflow-wrap:anywhere]">{name}</h2>
          )}
        </div>

        {writing ? (
          <textarea
            ref={bodyRef}
            aria-label={t('本文')}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onSelect={(e) => {
              const { selectionStart, selectionEnd } = e.currentTarget
              selectionRef.current = { start: selectionStart, end: selectionEnd }
            }}
            placeholder={t('Markdownで書けます。`で囲んだ文字は、伏せて表示します。')}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className={cn(
              'kagero-big min-h-[200px] w-full flex-1 resize-none bg-transparent pt-3.5 pb-6 outline-none placeholder:text-[var(--kagero-muted)]',
              bodyText
            )}
          />
        ) : (
          <div className={cn('pt-3.5 pb-6', bodyText)}>
            {conflict && (
              <p className="mb-3 text-base leading-relaxed text-[var(--kagero-warn)]">
                {conflict === 'sync'
                  ? t(
                      '別の端末でも書き直していたので、両方を残しました。見比べて、要らないほうをゴミ箱へ移してください。'
                    )
                  : t(
                      'バックアップの内容が今と違ったので、両方を残しました。見比べて、要らないほうをゴミ箱へ移してください。'
                    )}
              </p>
            )}
            <ReadView content={content} onChange={(update) => setContent(update)} />
          </div>
        )}
      </div>

      <footer
        className={cn(
          'shrink-0 border-t border-[var(--kagero-text)]',
          (writing || !screen) && 'safe-bottom'
        )}
      >
        <div className={cn('flex h-[72px] items-end gap-2', inset)}>
          {writing ? (
            [
              [t('選んだ文字'), t('を伏せる'), hideSelection] as const,
              [t('パスワード'), t('を作る'), () => setShowPwGen(true)] as const,
              [t('IDとPassの'), t('行を入れる'), insertLoginLines] as const
            ].map(([first, second, run]) => (
              <button
                key={first}
                type="button"
                // Keep the cursor, and the phone keyboard, where they are
                onMouseDown={(e) => e.preventDefault()}
                onClick={run}
                className={cn(
                  'kagero-btn-ghost kagero-btn-two-line leading-[21px]',
                  screen ? 'flex-1' : 'w-40'
                )}
              >
                <span>
                  {first}
                  <br />
                  {second}
                </span>
              </button>
            ))
          ) : (
            <div className={cn('flex w-full items-center', screen ? 'justify-between' : 'gap-8')}>
              {revisions.length > 0 && (
                <button
                  type="button"
                  onClick={() => void openHistory()}
                  className="kagero-link h-12 text-base"
                >
                  {t('書き直す前の内容を見る')}
                </button>
              )}
              <IconButton
                icon={Trash2}
                label={note?.decryptionError ? t('完全に消す') : t('ゴミ箱へ移す')}
                onClick={() => void handleDelete()}
                className={cn('-mr-3', screen && 'ml-auto')}
              />
            </div>
          )}
        </div>
      </footer>

      {showPwGen && (
        <PasswordGeneratorModal
          open={true}
          onClose={() => setShowPwGen(false)}
          onInsert={insertPassword}
        />
      )}
    </>
  )
}
