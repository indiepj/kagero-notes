import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConfirmProvider } from '@/context/ConfirmContext'
import { ToastProvider } from '@/context/ToastContext'
import { saveBeforeUpdate } from '@/lib/beforeUpdate'
import type { DecryptedNote } from '@/lib/decryptedNote'
import { NotePane } from '../NotePane'

interface SaveInput {
  id?: string
  title: string
  content: string
  pinned?: boolean
  skipSnapshot?: boolean
}

const saves: SaveInput[] = []
let store: (note: DecryptedNote) => void = () => {}

const saveNote = vi.fn(async (input: SaveInput): Promise<DecryptedNote> => {
  saves.push(input)
  const saved = makeNote(input.id ?? 'new-note', input.title, input.content)
  store(saved)
  return saved
})

const mockLoadNoteRevisions = vi.fn().mockResolvedValue([])

vi.mock('@/context/VaultContext', () => ({
  useVault: () => ({
    saveNote,
    softDeleteNote: vi.fn(),
    loadNoteRevisions: mockLoadNoteRevisions,
    restoreFromRevision: vi.fn()
  })
}))

function makeNote(id: string, title: string, content: string): DecryptedNote {
  return {
    id,
    title,
    content,
    pinned: false,
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
    deleted_at: null,
    sync_status: 'dirty'
  }
}

/** Mirrors NoteDashboard: the open note comes from the store, selected by the id onSaved reports */
function Harness({ initial, onClose }: { initial: DecryptedNote | null; onClose: () => void }) {
  const [stored, setStored] = useState<DecryptedNote | null>(initial)
  const [selectedId, setSelectedId] = useState<string | null>(initial?.id ?? null)
  store = setStored
  return (
    <NotePane
      layout="screen"
      note={stored && stored.id === selectedId ? stored : null}
      onClose={onClose}
      onSaved={(id) => setSelectedId(id)}
    />
  )
}

function renderEditor(initial: DecryptedNote | null) {
  const onClose = vi.fn()
  render(
    <ToastProvider>
      <ConfirmProvider>
        <Harness initial={initial} onClose={onClose} />
      </ConfirmProvider>
    </ToastProvider>
  )
  return { onClose }
}

const titleInput = () => screen.getByLabelText('題名') as HTMLTextAreaElement
const bodyInput = () => screen.getByLabelText('本文') as HTMLTextAreaElement
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } })
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

describe('NotePane auto-save', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    saves.length = 0
    saveNote.mockClear()
  })
  afterEach(() => vi.useRealTimers())

  it('keeps the version from before the edit in history, then skips further auto-save snapshots', async () => {
    renderEditor(makeNote('n1', '口座', '元の本文'))
    fireEvent.click(screen.getByRole('button', { name: '書き直す' }))

    type(bodyInput(), '編集1')
    await wait(2500)
    type(bodyInput(), '編集2')
    await wait(2500)

    expect(saves.map((s) => [s.content, s.skipSnapshot])).toEqual([
      ['編集1', false],
      ['編集2', true]
    ])
  })

  it('saves every 10 seconds while typing never pauses, as one version in history', async () => {
    renderEditor(makeNote('n1', '口座', '元の本文'))
    fireEvent.click(screen.getByRole('button', { name: '書き直す' }))

    for (let second = 1; second <= 25; second++) {
      type(bodyInput(), `${second}秒`)
      await wait(1000)
    }

    expect(saves.map((s) => [s.content, s.skipSnapshot])).toEqual([
      ['10秒', false],
      ['20秒', true]
    ])
    expect(bodyInput().value).toBe('25秒')

    await wait(2500)
    expect(saves.at(-1)?.content).toBe('25秒')
    expect(saves).toHaveLength(3)
  })

  it('snapshots an explicitly saved version before auto-save overwrites it', async () => {
    renderEditor(makeNote('n1', '口座', '元の本文'))
    fireEvent.click(screen.getByRole('button', { name: '書き直す' }))

    type(bodyInput(), '自動')
    await wait(2500)
    type(bodyInput(), '手動で保存した版')
    fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    await wait(0)
    type(bodyInput(), '続き')
    await wait(2500)

    expect(saves.map((s) => [s.content, Boolean(s.skipSnapshot)])).toEqual([
      ['自動', false],
      ['手動で保存した版', false],
      ['続き', false]
    ])
  })

  it('snapshots a version that background sync brought in while the editor was open', async () => {
    renderEditor(makeNote('n1', '口座', '元の本文'))
    fireEvent.click(screen.getByRole('button', { name: '書き直す' }))

    type(bodyInput(), '編集1')
    await wait(2500)
    type(bodyInput(), '編集2')
    act(() => store(makeNote('n1', '口座', '別の端末で書いた本文')))
    await wait(2500)

    expect(saves.at(-1)).toMatchObject({ content: '編集2', skipSnapshot: false })
  })

  it('stays in edit mode and keeps typed text when a new note is auto-saved', async () => {
    renderEditor(null)
    type(titleInput(), '新しいメモ')
    type(bodyInput(), '書いている途中')
    await wait(2500)

    expect(saves).toHaveLength(1)
    expect(bodyInput()?.value).toBe('書いている途中')
    type(bodyInput(), '書いている途中の続き')
    await wait(2500)
    expect(saves.at(-1)).toMatchObject({ id: saves[0].id, content: '書いている途中の続き' })
  })

  it('creates one note, with the newest text last, when saved by hand during auto-save', async () => {
    renderEditor(null)
    type(titleInput(), '新しいメモ')
    type(bodyInput(), '自動保存の内容')
    let finishAutoSave = () => {}
    saveNote.mockImplementationOnce(async (input) => {
      await new Promise<void>((r) => {
        finishAutoSave = r
      })
      saves.push(input)
      return makeNote(input.id ?? 'new-note', input.title, input.content)
    })
    await wait(2500)
    type(bodyInput(), '手動保存の内容')
    fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    await wait(0)
    finishAutoSave()
    await wait(0)

    expect(saves.map((s) => s.content)).toEqual(['自動保存の内容', '手動保存の内容'])
    expect(saves[0].id).toBeTruthy()
    expect(saves[1].id).toBe(saves[0].id)
  })

  it('does not keep re-saving, or trim the field, when the title ends with a space', async () => {
    renderEditor(makeNote('n1', '口座', '元の本文'))
    fireEvent.click(screen.getByRole('button', { name: '書き直す' }))
    type(titleInput(), '口座 メモ ')
    for (let i = 0; i < 4; i++) await wait(2500)

    expect(saves).toHaveLength(1)
    expect(titleInput().value).toBe('口座 メモ ')
  })

  it('stores the text when closing, and asks nothing', async () => {
    const { onClose } = renderEditor(makeNote('n1', '口座', '元の本文'))
    fireEvent.click(screen.getByRole('button', { name: '書き直す' }))
    type(bodyInput(), '編集1')
    fireEvent.click(screen.getByRole('button', { name: '一覧に戻る' }))
    await wait(0)

    expect(saves.map((s) => s.content)).toEqual(['編集1'])
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('stores the text at once when the page is about to reload into a new version', async () => {
    renderEditor(makeNote('n1', '口座', '元の本文'))
    fireEvent.click(screen.getByRole('button', { name: '書き直す' }))
    type(bodyInput(), '書いたばかり')
    await act(async () => expect(await saveBeforeUpdate()).toBe(true))
    expect(saves.map((s) => s.content)).toEqual(['書いたばかり'])
  })

  it('stores a note without a title, and stores nothing for a blank one', async () => {
    const { onClose } = renderEditor(null)
    fireEvent.click(screen.getByRole('button', { name: '一覧に戻る' }))
    await wait(0)
    expect(saves).toHaveLength(0)
    expect(onClose).toHaveBeenCalledTimes(1)

    type(bodyInput(), '題名のない本文')
    fireEvent.click(screen.getByRole('button', { name: '書き終える' }))
    await wait(0)
    expect(saves).toMatchObject([{ title: '', content: '題名のない本文' }])
    expect(screen.getByRole('heading', { name: '題名なし' })).toBeTruthy()
  })

  it('stays open and keeps the text when it cannot be stored', async () => {
    const { onClose } = renderEditor(makeNote('n1', '口座', '元の本文'))
    fireEvent.click(screen.getByRole('button', { name: '書き直す' }))
    type(bodyInput(), '大事な変更')
    saveNote.mockRejectedValueOnce(new Error('書き込めません'))
    fireEvent.click(screen.getByRole('button', { name: '一覧に戻る' }))
    await wait(0)

    expect(onClose).not.toHaveBeenCalled()
    expect(bodyInput().value).toBe('大事な変更')
    expect(screen.getAllByText('保存できませんでした').length).toBeGreaterThan(0)
  })

  it('keeps each finished text in history, without an extra copy for the auto-saved one', async () => {
    renderEditor(makeNote('n1', '口座', '元の本文'))
    fireEvent.click(screen.getByRole('button', { name: '書き直す' }))
    type(bodyInput(), '1回目')
    await wait(2500)
    fireEvent.click(screen.getByRole('button', { name: '書き終える' }))
    await wait(0)
    fireEvent.click(screen.getByRole('button', { name: '書き直す' }))
    type(bodyInput(), '2回目')
    fireEvent.click(screen.getByRole('button', { name: '書き終える' }))
    await wait(0)

    expect(saves.map((s) => [s.content, s.skipSnapshot])).toEqual([
      ['1回目', false],
      ['2回目', false]
    ])
  })

  it('hides the selected words, and puts a login block on a new line', async () => {
    renderEditor(makeNote('n1', '口座', '番号 1234'))
    fireEvent.click(screen.getByRole('button', { name: '書き直す' }))
    bodyInput().setSelectionRange(3, 7)
    fireEvent.select(bodyInput())
    fireEvent.click(screen.getByRole('button', { name: /選んだ文字/ }))
    expect(bodyInput().value).toBe('番号 `1234`')

    bodyInput().setSelectionRange(9, 9)
    fireEvent.select(bodyInput())
    fireEvent.click(screen.getByRole('button', { name: /IDとPass/ }))
    expect(bodyInput().value).toBe('番号 `1234`\n- **ID**: ``\n- **Pass**: ``\n')
  })
})
