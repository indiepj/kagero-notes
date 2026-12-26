import {
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState
} from 'react'
import { t } from '@/i18n'
import type { DecryptedNote } from '@/lib/decryptedNote'
import { cn, describeTasks, describeTitle, summarizeNote } from '@/lib/utils'

interface NoteListProps {
  /** In list order, top first */
  notes: DecryptedNote[]
  /** The note shown beside the list on wide windows */
  currentId: string | null
  sorting: boolean
  scrollRef: RefObject<HTMLElement | null>
  onOpen: (noteId: string) => void
  onMove: (noteId: string, toIndex: number) => void
}

interface Drag {
  id: string
  from: number
  to: number
  /** How far the row has been carried, in px */
  offset: number
  height: number
}

const EDGE_PX = 48
const EDGE_SPEED = 8

/**
 * The rows of the list. While sorting, a row is carried by its grip: the rows only slide on
 * screen until the finger lifts, and the list itself changes once, on release. (Moving the
 * elements during the drag would make phones lose track of the finger.)
 */
export function NoteList({ notes, currentId, sorting, scrollRef, onOpen, onMove }: NoteListProps) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const rowsRef = useRef(new Map<string, HTMLElement>())
  const stopRef = useRef<(() => void) | null>(null)

  const update = useCallback((next: Drag | null) => {
    dragRef.current = next
    setDrag(next)
  }, [])

  useEffect(() => () => stopRef.current?.(), [])
  useEffect(() => {
    if (!sorting) stopRef.current?.()
  }, [sorting])

  const startDrag = (e: ReactPointerEvent<HTMLButtonElement>, id: string, from: number) => {
    if (e.button !== 0 || dragRef.current) return
    e.preventDefault()
    e.currentTarget.focus()

    const scroller = scrollRef.current
    const startY = e.clientY
    const startScroll = scroller?.scrollTop ?? 0
    // Row edges within the scrolled content, as they are before anything moves
    const edges = notes.map((n) => {
      const rect = rowsRef.current.get(n.id)?.getBoundingClientRect()
      return { top: (rect?.top ?? 0) + startScroll, height: rect?.height ?? 0 }
    })
    const own = edges[from]
    if (!own) return
    const pointerId = e.pointerId
    let pointerY = startY
    let frame = 0

    const place = () => {
      const offset = pointerY - startY + (scroller?.scrollTop ?? 0) - startScroll
      const middle = own.top + own.height / 2 + offset
      let to = from
      edges.forEach((edge, i) => {
        const center = edge.top + edge.height / 2
        if (i < from && middle < center) to = Math.min(to, i)
        if (i > from && middle > center) to = Math.max(to, i)
      })
      update({ id, from, to, offset, height: own.height })
    }

    const scrollAtEdges = () => {
      if (scroller) {
        const box = scroller.getBoundingClientRect()
        const before = scroller.scrollTop
        if (pointerY < box.top + EDGE_PX) scroller.scrollTop -= EDGE_SPEED
        else if (pointerY > box.bottom - EDGE_PX) scroller.scrollTop += EDGE_SPEED
        if (scroller.scrollTop !== before) place()
      }
      frame = window.requestAnimationFrame(scrollAtEdges)
    }

    const onPointerMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return
      pointerY = ev.clientY
      place()
    }
    const stop = () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
      stopRef.current = null
      update(null)
    }
    const onPointerUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return
      const last = dragRef.current
      stop()
      if (last && last.to !== last.from) onMove(id, last.to)
    }
    const onPointerCancel = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) stop()
    }

    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    stopRef.current = stop
    place()
    frame = window.requestAnimationFrame(scrollAtEdges)
  }

  const handleGripKey = (e: KeyboardEvent<HTMLButtonElement>, id: string, index: number) => {
    const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
    if (step === 0) return
    e.preventDefault()
    const to = index + step
    if (to >= 0 && to < notes.length) onMove(id, to)
  }

  const shiftOf = (index: number): number => {
    if (!drag || index === drag.from) return drag?.offset ?? 0
    if (index > drag.from && index <= drag.to) return -drag.height
    if (index < drag.from && index >= drag.to) return drag.height
    return 0
  }

  return (
    <ul>
      {notes.map((note, index) => {
        const { name, conflict } = describeTitle(note.title)
        const held = drag?.id === note.id
        const current = !sorting && note.id === currentId
        // What Kagero says of the note is set in the sans; the note's own words, in the serif
        const words = conflict || describeTasks(note.content) ? '' : summarizeNote(note.content)
        const remark =
          conflict === 'sync'
            ? t('別の端末で書いた内容です。見比べて、要らないほうをゴミ箱へ移してください。')
            : conflict === 'backup'
              ? t(
                  'バックアップから戻した内容です。見比べて、要らないほうをゴミ箱へ移してください。'
                )
              : describeTasks(note.content) || (note.content ? t('伏せた文字だけ') : t('本文なし'))
        const text = (
          <>
            <span className="kagero-title-sm text-xl leading-[30px] [overflow-wrap:anywhere]">
              {name}
            </span>
            <span
              className={cn(
                'block max-w-full leading-5',
                words ? 'kagero-serif text-sm' : conflict ? 'text-sm' : 'text-xs',
                conflict ? 'text-[var(--kagero-warn)]' : 'truncate text-[var(--kagero-muted)]',
                (current || held) && !conflict && 'text-[var(--kagero-text)]'
              )}
            >
              {words || remark}
            </span>
          </>
        )
        const rowClass =
          'flex min-h-[72px] min-w-0 flex-1 flex-col items-start justify-center gap-px px-5 py-2 text-left lg:px-6'

        return (
          <li
            key={note.id}
            ref={(el) => {
              if (el) rowsRef.current.set(note.id, el)
              else rowsRef.current.delete(note.id)
            }}
            style={drag ? { transform: `translateY(${shiftOf(index)}px)` } : undefined}
            className={cn(
              'relative flex items-center border-b border-[var(--kagero-line)]',
              drag && !held && 'transition-transform duration-150 motion-reduce:transition-none',
              held && 'z-10 bg-[var(--kagero-key)]',
              current && 'bg-[var(--kagero-surface)] shadow-[inset_4px_0_0_var(--kagero-text)]'
            )}
          >
            {sorting ? (
              <div className={rowClass}>{text}</div>
            ) : (
              <button
                type="button"
                aria-current={current || undefined}
                onClick={() => onOpen(note.id)}
                className={cn(rowClass, 'cursor-pointer active:bg-[var(--kagero-surface)]')}
              >
                {text}
              </button>
            )}
            {sorting && (
              <button
                type="button"
                aria-label={t('{0}を動かす。上下の矢印キーでも動かせます', name)}
                onPointerDown={(e) => startDrag(e, note.id, index)}
                onKeyDown={(e) => handleGripKey(e, note.id, index)}
                className="mr-2 grid h-[52px] w-14 shrink-0 cursor-grab touch-none place-items-center select-none active:cursor-grabbing"
              >
                <svg
                  aria-hidden="true"
                  width="28"
                  height="20"
                  viewBox="0 0 28 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                >
                  <path d="M2 3h24M2 10h24M2 17h24" />
                </svg>
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}
