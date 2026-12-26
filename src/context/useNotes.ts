import { useCallback, useMemo, useRef } from 'react'
import { t } from '@/i18n'
import { decryptNote, encryptNote, type NotePayload } from '@/lib/crypto'
import { noteRepository, type StoredNoteRecord } from '@/lib/db'
import type { DecryptedNote } from '@/lib/decryptedNote'
import { compareByOrder, orderOnTop, planMove } from '@/lib/noteOrder'
import { createHttpDriveClient } from '@/lib/sync'
import type { DriveSync } from './useDriveSync'
import type { VaultCore } from './useVaultCore'
import type { DecryptedRevision } from './vaultTypes'

/** Writing, moving, deleting and restoring notes. Each is encrypted and stored before it shows */
export function useNotes(
  { vaultDoc, vaultKey, vaultKeyRef, allNotes, setAllNotes, refreshDirtyCount }: VaultCore,
  { api: { googleConnected }, scheduleAutoSync }: DriveSync
) {
  const allNotesRef = useRef<DecryptedNote[]>([])
  allNotesRef.current = allNotes
  const activeNotes = useCallback(
    () => allNotesRef.current.filter((n) => n.deleted_at === null).sort(compareByOrder),
    []
  )

  const saveNote = useCallback(
    async (input: {
      id?: string
      title: string
      content: string
      pinned?: boolean
      skipSnapshot?: boolean
    }) => {
      if (!vaultKey || !vaultDoc) {
        throw new Error(t('ロックされています。開いてから、もう一度お試しください。'))
      }

      const noteId = input.id || crypto.randomUUID()
      const existing = input.id ? await noteRepository.getNote(input.id) : undefined
      const now = new Date().toISOString()
      // Read the position from the stored note, so a save never undoes a move made meanwhile.
      // A note that has none keeps none, and one that cannot be read is written as a new one.
      const storedPayload = existing
        ? await decryptNote(vaultKey, existing.document).catch(() => null)
        : null
      const order = existing ? storedPayload?.order : orderOnTop(activeNotes())
      const pinned = input.pinned ?? Boolean(storedPayload?.pinned)

      const encryptedDoc = await encryptNote(
        vaultDoc.vault_id,
        vaultKey,
        noteId,
        {
          title: input.title,
          content: input.content,
          pinned,
          order
        },
        {
          created_at: existing?.document.created_at ?? now,
          updated_at: now,
          deleted_at: null
        }
      )

      const stored = await noteRepository.saveNote(encryptedDoc, {
        snapshotReason: 'before_edit',
        skipSnapshot: input.skipSnapshot,
        sync_status: 'dirty'
      })

      const decrypted: DecryptedNote = {
        id: stored.id,
        title: input.title,
        content: input.content,
        pinned,
        order,
        created_at: stored.document.created_at,
        updated_at: stored.updated_at,
        deleted_at: stored.deleted_at,
        sync_status: stored.sync_status
      }

      // Locked while this was being written: it is stored, but must not reappear in memory
      if (vaultKeyRef.current === null) return decrypted
      setAllNotes((prev) => {
        const idx = prev.findIndex((n) => n.id === decrypted.id)
        if (idx === -1) return [decrypted, ...prev]
        const next = [...prev]
        next[idx] = decrypted
        return next
      })
      await refreshDirtyCount()
      scheduleAutoSync()
      return decrypted
    },
    [refreshDirtyCount, scheduleAutoSync, vaultDoc, vaultKey, activeNotes, vaultKeyRef, setAllNotes]
  )

  // Moves run one at a time, each against the list the previous one left behind
  const moveQueueRef = useRef<Promise<unknown>>(Promise.resolve())

  const moveNote = useCallback(
    (noteId: string, toIndex: number): Promise<void> => {
      const run = async () => {
        if (!vaultKey || !vaultDoc) {
          throw new Error(t('ロックされています。開いてから、もう一度お試しください。'))
        }
        const changes = planMove(activeNotes(), noteId, toIndex)
        for (const [id, order] of changes) {
          let stored: StoredNoteRecord | null = null
          // The open note may be auto-saved at the same moment: always move its newest text
          for (let attempt = 0; !stored && attempt < 5; attempt++) {
            const existing = await noteRepository.getNote(id)
            if (!existing) break
            const payload = await decryptNote(vaultKey, existing.document)
            // The text is untouched, so neither the update time nor the history changes
            const document = await encryptNote(
              vaultDoc.vault_id,
              vaultKey,
              id,
              { ...payload, order },
              {
                created_at: existing.document.created_at,
                updated_at: existing.document.updated_at,
                deleted_at: existing.document.deleted_at
              }
            )
            stored = await noteRepository.saveNotePosition(document, existing.document)
          }
          if (!stored) continue
          const status = stored.sync_status
          if (vaultKeyRef.current === null) return
          const apply = (list: DecryptedNote[]) =>
            list.map((n) => (n.id === id ? { ...n, order, sync_status: status } : n))
          allNotesRef.current = apply(allNotesRef.current)
          setAllNotes(apply)
        }
        if (changes.size === 0) return
        await refreshDirtyCount()
        scheduleAutoSync()
      }
      const result = moveQueueRef.current.then(run)
      moveQueueRef.current = result.catch(() => {})
      return result
    },
    [refreshDirtyCount, scheduleAutoSync, vaultDoc, vaultKey, activeNotes, vaultKeyRef, setAllNotes]
  )

  const softDeleteNote = useCallback(
    async (noteId: string) => {
      if (!vaultKey || !vaultDoc) {
        throw new Error(t('ロックされています。開いてから、もう一度お試しください。'))
      }
      const existing = await noteRepository.getNote(noteId)
      if (!existing) return
      const payload = await decryptNote(vaultKey, existing.document)
      const now = new Date().toISOString()
      const updatedDocument = await encryptNote(vaultDoc.vault_id, vaultKey, noteId, payload, {
        created_at: existing.document.created_at,
        updated_at: now,
        deleted_at: now
      })
      const updated = await noteRepository.softDeleteNote(noteId, updatedDocument)
      if (!updated) return
      setAllNotes((prev) =>
        prev.map((n) =>
          n.id === noteId
            ? {
                ...n,
                deleted_at: updated.deleted_at,
                updated_at: updated.updated_at,
                sync_status: updated.sync_status
              }
            : n
        )
      )
      await refreshDirtyCount()
      scheduleAutoSync()
    },
    [refreshDirtyCount, scheduleAutoSync, vaultDoc, vaultKey, setAllNotes]
  )

  const restoreNote = useCallback(
    async (noteId: string) => {
      if (!vaultKey || !vaultDoc) {
        throw new Error(t('ロックされています。開いてから、もう一度お試しください。'))
      }
      const existing = await noteRepository.getNote(noteId)
      if (!existing) return
      // A restored note goes to the top, like a new one
      const order = orderOnTop(activeNotes())
      const payload = { ...(await decryptNote(vaultKey, existing.document)), order }
      const now = new Date().toISOString()
      const updatedDocument = await encryptNote(vaultDoc.vault_id, vaultKey, noteId, payload, {
        created_at: existing.document.created_at,
        updated_at: now,
        deleted_at: null
      })
      const updated = await noteRepository.restoreNote(noteId, updatedDocument)
      if (!updated) return
      setAllNotes((prev) =>
        prev.map((n) =>
          n.id === noteId
            ? {
                ...n,
                order,
                deleted_at: null,
                updated_at: updated.updated_at,
                sync_status: updated.sync_status
              }
            : n
        )
      )
      await refreshDirtyCount()
      scheduleAutoSync()
    },
    [refreshDirtyCount, scheduleAutoSync, vaultDoc, vaultKey, activeNotes, setAllNotes]
  )

  const permanentlyDeleteNote = useCallback(
    async (noteId: string) => {
      const existing = await noteRepository.getNote(noteId)
      let deletedOnRemote = false

      if (existing?.drive_file_id && googleConnected && navigator.onLine) {
        try {
          const drive = createHttpDriveClient()
          await drive.deleteFile(existing.drive_file_id)
          deletedOnRemote = true
        } catch {
          deletedOnRemote = false
        }
      }

      // If note existed on Drive (or might have synced) and wasn't deleted remotely yet,
      // queue its deletion so next sync removes it from Drive instead of resurrecting it!
      if (!deletedOnRemote && (existing?.drive_file_id || existing?.sync_status === 'synced')) {
        await noteRepository.queuePendingRemoteDelete(noteId, existing.drive_file_id ?? null)
      }

      await noteRepository.permanentlyDeleteNote(noteId)
      setAllNotes((prev) => prev.filter((n) => n.id !== noteId))
      await refreshDirtyCount()
    },
    [googleConnected, refreshDirtyCount, setAllNotes]
  )

  const loadNoteRevisions = useCallback(
    async (noteId: string): Promise<DecryptedRevision[]> => {
      if (!vaultKey) return []
      const records = await noteRepository.listRevisions(noteId)
      const results: DecryptedRevision[] = []
      // Newest first. One that says the same as what replaced it (the note was only moved, or
      // went to the trash and back) is nothing to go back to
      const current = await noteRepository.getNote(noteId)
      let newer = current && (await decryptNote(vaultKey, current.document).catch(() => null))
      for (const rec of records) {
        if (rec.rev_id === undefined) continue
        try {
          const payload = await decryptNote(vaultKey, rec.document)
          const same = newer?.title === payload.title && newer.content === payload.content
          newer = payload
          if (same) continue
          results.push({
            rev_id: rec.rev_id,
            saved_at: rec.saved_at,
            reason: rec.reason,
            payload
          })
        } catch {
          // Skip corrupted revision
        }
      }
      return results
    },
    [vaultKey]
  )

  const restoreFromRevision = useCallback(
    async (noteId: string, revisionPayload: NotePayload) => {
      return await saveNote({
        id: noteId,
        title: revisionPayload.title,
        content: revisionPayload.content
      })
    },
    [saveNote]
  )

  const notes = useMemo(
    () => allNotes.filter((n) => n.deleted_at === null).sort(compareByOrder),
    [allNotes]
  )
  // Most recently thrown away first
  const trashedNotes = useMemo(
    () =>
      allNotes
        .filter((n) => n.deleted_at !== null)
        .sort((a, b) => (b.deleted_at ?? '').localeCompare(a.deleted_at ?? '')),
    [allNotes]
  )

  return {
    notes,
    trashedNotes,
    saveNote,
    moveNote,
    softDeleteNote,
    restoreNote,
    permanentlyDeleteNote,
    loadNoteRevisions,
    restoreFromRevision
  }
}
