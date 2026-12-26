import 'fake-indexeddb/auto'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { EncryptedNoteDocument } from '@/lib/crypto'
import { db, noteRepository } from '@/lib/db'
import { ResetDevicePanel } from '../ResetDevicePanel'

const doc = (id: string, deleted_at: string | null = null) =>
  ({ id, updated_at: '2026-12-01T00:00:00.000Z', deleted_at }) as EncryptedNoteDocument

describe('ResetDevicePanel', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })

  it('says how many notes are not on Google Drive, trash included, without needing the key', async () => {
    await noteRepository.saveNote(doc('a'), { sync_status: 'synced' })
    await noteRepository.saveNote(doc('b'), { sync_status: 'dirty' })
    await noteRepository.saveNote(doc('c', '2026-12-02T00:00:00.000Z'), { sync_status: 'conflict' })
    render(<ResetDevicePanel inputId="x" onReset={vi.fn()} />)
    expect(
      await screen.findByText(
        /メモ3件（ゴミ箱を含む）のうち、2\s*件はGoogle Driveに同期していません/
      )
    ).toBeTruthy()
  })

  it('keeps the general warning when everything is synced', async () => {
    await noteRepository.saveNote(doc('a'), { sync_status: 'synced' })
    render(<ResetDevicePanel inputId="x" onReset={vi.fn()} />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.getByText('Google Driveに同期していないメモは、二度と戻せません。')).toBeTruthy()
    expect(screen.queryByText(/同期していません/)).toBeNull()
  })
})
