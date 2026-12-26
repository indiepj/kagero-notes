import { t } from '@/i18n'
import {
  checkVaultSeal,
  decryptNote,
  type EncryptedNoteDocument,
  encryptNote,
  NOTE_SCHEMA_VERSION,
  sealVault,
  type VaultDocument,
  validateEncryptedNoteDocument,
  validateVaultDocument
} from '@/lib/crypto'
import { type createNoteRepository, noteRepository as defaultRepo } from '@/lib/db'
import { orderOf } from '@/lib/noteOrder'
import { findExpiredTrash } from '@/lib/trash'
import type { DriveFileMeta, GoogleDriveClient } from './driveClient'

export const VAULT_FILENAME = 'vault.json'
export const NOTE_PREFIX = 'note_'
export const NOTE_SUFFIX = '.json'
const SYNC_CONCURRENCY = 6

export interface VaultMismatchResult {
  status: 'vault_mismatch'
  localVaultId: string
  remoteVaultId: string
  remoteVault: VaultDocument
  remoteVaultFileId: string
  remoteVaultMd5: string | null
}

export interface SyncSuccessResult {
  status: 'ok'
  vaultPulled: boolean
  vaultPushed: boolean
  notesDownloaded: number
  notesUploaded: number
  notesDeletedLocally: number
  conflictCopiesCreated: number
  pendingConflictsWhileLocked: number
  trashedPurged: number
  /** The file on Drive was not genuine, and was replaced with the one of this device */
  vaultRepaired: boolean
  /** Neither the file on Drive nor the one of this device could be shown to be genuine */
  vaultSuspect: boolean
  remoteInvalid: string[]
  syncedAt: string
}

type SyncResult = SyncSuccessResult | VaultMismatchResult

function noteFilename(noteId: string): string {
  return `${NOTE_PREFIX}${noteId}${NOTE_SUFFIX}`
}

function extractNoteIdFromFilename(filename: string): string | null {
  if (!filename.startsWith(NOTE_PREFIX) || !filename.endsWith(NOTE_SUFFIX)) {
    return null
  }
  const id = filename.slice(NOTE_PREFIX.length, -NOTE_SUFFIX.length)
  return id.length > 0 ? id : null
}

function formatConflictStamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function parseJsonStrict(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function mergeVaultSlots(
  local: VaultDocument,
  remote: VaultDocument,
  nowIso: string
): VaultDocument | null {
  const pickSlot = <T>(
    localSlot: T,
    remoteSlot: T,
    localTimestamp: string,
    remoteTimestamp: string
  ): T | null => {
    if (JSON.stringify(localSlot) === JSON.stringify(remoteSlot)) {
      return localSlot
    }
    const localMs = Date.parse(localTimestamp)
    const remoteMs = Date.parse(remoteTimestamp)
    if (Number.isNaN(localMs) || Number.isNaN(remoteMs) || localMs === remoteMs) {
      return null
    }
    return localMs > remoteMs ? localSlot : remoteSlot
  }

  const mergedPassword = pickSlot(
    local.slots.password,
    remote.slots.password,
    local.slots.password.updated_at ?? local.created_at,
    remote.slots.password.updated_at ?? remote.created_at
  )
  const mergedRecovery = pickSlot(
    local.slots.recovery,
    remote.slots.recovery,
    local.slots.recovery.updated_at ?? local.slots.recovery.created_at,
    remote.slots.recovery.updated_at ?? remote.slots.recovery.created_at
  )

  if (!mergedPassword || !mergedRecovery) {
    return null
  }

  const { seal: _, ...rest } = local
  return {
    ...rest,
    version: Math.max(local.version, remote.version) + 1,
    updated_at: nowIso,
    slots: {
      password: mergedPassword,
      recovery: mergedRecovery
    }
  }
}

/**
 * After a failure no new item is started, and the error is thrown only once every running
 * transfer has settled. Transfers left running would overlap the next sync, which could take
 * a note uploaded after its file listing for one deleted elsewhere.
 */
async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>
): Promise<void> {
  if (items.length === 0) return
  let cursor = 0
  let failure: { error: unknown } | null = null
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length && !failure) {
      const idx = cursor++
      try {
        await worker(items[idx]!)
      } catch (error) {
        failure ??= { error }
      }
    }
  })
  await Promise.all(workers)
  if (failure) throw (failure as { error: unknown }).error
}

interface SyncEngineOptions {
  drive: GoogleDriveClient
  repo?: ReturnType<typeof createNoteRepository>
  vaultKey?: CryptoKey | null
  now?: () => Date
}

/**
 * 3-Way Delta Sync Engine for Google Drive appDataFolder.
 * - Uses 1 files.list call with md5Checksum to avoid N+1 downloads.
 * - Flushes queued offline permanent deletes before diffing so purged notes never resurrect.
 * - Strictly guards against vault_id mismatch (never overwrites an existing remote vault).
 * - Never creates duplicate note_revisions snapshots on metadata-only sync writes.
 * - Processes note transfers with bounded concurrency (6) for fast initial sync.
 * - Never silently drops edits on conflict: creates a Conflict Copy when unlocked, or marks
 *   sync_status='conflict' until unlocked so AAD integrity is preserved.
 * - Auto-purges soft-deleted notes older than 30 days from both local DB and Drive.
 */
export async function runDeltaSync(options: SyncEngineOptions): Promise<SyncResult> {
  const { drive, vaultKey = null } = options

  // Another device may only have moved the note: then there is nothing new to keep in the history
  const hasSameText = async (a: EncryptedNoteDocument, b: EncryptedNoteDocument) => {
    if (!vaultKey) return false
    try {
      const [one, other] = [await decryptNote(vaultKey, a), await decryptNote(vaultKey, b)]
      return one.title === other.title && one.content === other.content
    } catch {
      return false
    }
  }
  const repo = options.repo ?? defaultRepo
  const nowDate = options.now ? options.now() : new Date()
  const nowIso = nowDate.toISOString()

  const summary: SyncSuccessResult = {
    status: 'ok',
    vaultPulled: false,
    vaultPushed: false,
    notesDownloaded: 0,
    notesUploaded: 0,
    notesDeletedLocally: 0,
    conflictCopiesCreated: 0,
    pendingConflictsWhileLocked: 0,
    trashedPurged: 0,
    vaultRepaired: false,
    vaultSuspect: false,
    remoteInvalid: [],
    syncedAt: nowIso
  }

  // Step 1: Fetch entire appDataFolder metadata list (usually 1 HTTP request)
  const remoteFiles = await drive.listAppDataFiles()
  const remoteVaultFile = remoteFiles.find((f) => f.name === VAULT_FILENAME) ?? null
  const remoteNoteMap = new Map<string, DriveFileMeta>()

  for (const file of remoteFiles) {
    const noteId = extractNoteIdFromFilename(file.name)
    if (noteId) {
      const prev = remoteNoteMap.get(noteId)
      if (!prev || new Date(file.modifiedTime) > new Date(prev.modifiedTime)) {
        remoteNoteMap.set(noteId, file)
      }
    }
  }

  // Step 2: Sync vault.json with strict vault_id mismatch guard
  let localVaultMeta = await repo.getVaultMeta()

  if (!localVaultMeta && !remoteVaultFile) {
    await repo.setAppMeta('last_sync_at', nowIso)
    return summary
  }

  let remoteVaultCreatedThisSync = false
  if (!localVaultMeta && remoteVaultFile) {
    const raw = await drive.downloadFile(remoteVaultFile.id)
    const parsed = parseJsonStrict(raw)
    if (!validateVaultDocument(parsed)) {
      throw new Error(t('Google Driveにある暗号鍵のファイルが壊れています。'))
    }
    localVaultMeta = await repo.saveVaultMeta(parsed, {
      drive_file_id: remoteVaultFile.id,
      last_synced_md5: remoteVaultFile.md5Checksum ?? null,
      dirty: false
    })
    summary.vaultPulled = true
  } else if (localVaultMeta && !remoteVaultFile) {
    // Notes marked 'synced' were synced to some other place (another account, or cloud data that
    // is gone). Record that they still need uploading BEFORE vault.json exists: if this upload is
    // interrupted, the next sync would otherwise read them as deleted elsewhere and trash them.
    for (const note of await repo.listNotes({ includeDeleted: true })) {
      if (note.sync_status !== 'synced' || remoteNoteMap.has(note.id)) continue
      await repo.applySyncWrite(note.document, {
        mode: 'upload',
        expectedSnapshot: note.document,
        skipSnapshot: true,
        sync_status: 'dirty',
        drive_file_id: null,
        base_md5: null
      })
    }
    const created = await drive.createFile(VAULT_FILENAME, JSON.stringify(localVaultMeta.vault))
    localVaultMeta = await repo.saveVaultMeta(localVaultMeta.vault, {
      drive_file_id: created.id,
      last_synced_md5: created.md5Checksum ?? null,
      dirty: false
    })
    summary.vaultPushed = true
    remoteVaultCreatedThisSync = true
  } else if (localVaultMeta && remoteVaultFile) {
    const remoteChanged =
      !localVaultMeta.last_synced_md5 ||
      remoteVaultFile.md5Checksum !== localVaultMeta.last_synced_md5

    if (remoteChanged || localVaultMeta.dirty) {
      const raw = await drive.downloadFile(remoteVaultFile.id)
      const parsed = parseJsonStrict(raw)
      if (!validateVaultDocument(parsed)) {
        throw new Error(t('Google Driveにある暗号鍵のファイルが壊れています。'))
      }

      // CRITICAL GUARD: Refuse to overwrite or mix different Vaults!
      if (parsed.vault_id !== localVaultMeta.vault.vault_id) {
        return {
          status: 'vault_mismatch',
          localVaultId: localVaultMeta.vault.vault_id,
          remoteVaultId: parsed.vault_id,
          remoteVault: parsed,
          remoteVaultFileId: remoteVaultFile.id,
          remoteVaultMd5: remoteVaultFile.md5Checksum ?? null
        }
      }

      const local = localVaultMeta.vault
      const push = async (vault: VaultDocument) => {
        const updated = await drive.updateFile(remoteVaultFile.id, JSON.stringify(vault))
        summary.vaultPushed = true
        return await repo.saveVaultMeta(vault, {
          drive_file_id: updated.id,
          last_synced_md5: updated.md5Checksum ?? null,
          dirty: false
        })
      }
      const adopt = async (vault: VaultDocument) =>
        await repo.saveVaultMeta(vault, {
          drive_file_id: remoteVaultFile.id,
          last_synced_md5: remoteVaultFile.md5Checksum ?? null,
          dirty: false
        })

      if (!remoteChanged) {
        localVaultMeta = await push(local)
      } else if (vaultKey) {
        // The slots in a file nobody vouches for may open nothing at all. Taking them in would
        // shut every device out for good, so only a file with the right seal is taken in
        const remoteGenuine = (await checkVaultSeal(parsed, vaultKey)) === 'valid'
        const localGenuine = (await checkVaultSeal(local, vaultKey)) === 'valid'

        if (!remoteGenuine && !localGenuine) {
          summary.vaultSuspect = true
        } else if (!remoteGenuine) {
          localVaultMeta = await push(local)
          summary.vaultRepaired = true
        } else if (!localGenuine) {
          localVaultMeta = await adopt(parsed)
          summary.vaultPulled = true
        } else if (localVaultMeta.dirty) {
          const merged = mergeVaultSlots(local, parsed, nowIso)
          if (!merged) {
            throw new Error(
              t(
                '別の端末でも、マスターパスワードか緊急用リカバリーキーを変えていました。どちらを使うか決められないため、同期を止めました。'
              )
            )
          }
          localVaultMeta = await push(await sealVault(merged, vaultKey))
          summary.vaultPulled = true
        } else if (parsed.version > local.version) {
          localVaultMeta = await adopt(parsed)
          summary.vaultPulled = true
        } else if (local.version > parsed.version) {
          localVaultMeta = await push(local)
        } else {
          localVaultMeta = await adopt(local)
        }
      }
      // Locked, there is no telling: a changed file waits until the vault is unlocked
    }
  }

  const activeVaultId = localVaultMeta!.vault.vault_id

  // Step 2.5: Flush queued offline permanent deletes BEFORE note diff (prevents resurrection!)
  const pendingDeletes = await repo.listPendingRemoteDeletes()
  for (const item of pendingDeletes) {
    const remote = remoteNoteMap.get(item.noteId)
    if (item.onlyIfMd5 !== undefined && remote && remote.md5Checksum !== item.onlyIfMd5) {
      // Restored or edited on another device since: keep it, and download it below
      await repo.removePendingRemoteDelete(item.noteId)
      continue
    }
    const fileIdToDelete = remote?.id ?? item.driveFileId
    if (fileIdToDelete) {
      try {
        await drive.deleteFile(fileIdToDelete)
        remoteNoteMap.delete(item.noteId)
        await repo.removePendingRemoteDelete(item.noteId)
        summary.trashedPurged++
      } catch {
        // Keep queued for next sync if Drive delete fails transiently; skip downloading it
        remoteNoteMap.delete(item.noteId)
      }
    } else {
      // Already gone on remote
      await repo.removePendingRemoteDelete(item.noteId)
    }
  }

  /** Of this vault, this note, and, while the key is here to tell, not damaged or forged */
  const isTrustedNote = async (
    input: unknown,
    noteId: string
  ): Promise<{ note: EncryptedNoteDocument } | null> => {
    if (!validateEncryptedNoteDocument(input)) return null
    if (input.vault_id !== activeVaultId || input.id !== noteId) return null
    if (vaultKey) {
      try {
        await decryptNote(vaultKey, input)
      } catch {
        return null
      }
    }
    return { note: input }
  }

  // Step 3: 3-way note delta sync (bounded concurrency)
  const localNotes = await repo.listNotes({ includeDeleted: true })
  const localNoteMap = new Map(localNotes.map((n) => [n.id, n]))
  const allNoteIds = Array.from(new Set([...localNoteMap.keys(), ...remoteNoteMap.keys()]))
  const stamp = formatConflictStamp(nowDate)

  await runWithConcurrency(allNoteIds, SYNC_CONCURRENCY, async (noteId) => {
    const local = localNoteMap.get(noteId)
    const remote = remoteNoteMap.get(noteId)

    // Case A: Only on Remote -> Download
    if (!local && remote) {
      const raw = await drive.downloadFile(remote.id)
      const parsed = parseJsonStrict(raw)
      if (
        !validateEncryptedNoteDocument(parsed) ||
        parsed.vault_id !== activeVaultId ||
        parsed.id !== noteId
      ) {
        summary.remoteInvalid.push(noteId)
        return
      }
      const res = await repo.applySyncWrite(parsed, {
        mode: 'download',
        expectedSnapshot: null,
        skipSnapshot: true,
        sync_status: 'synced',
        drive_file_id: remote.id,
        base_md5: remote.md5Checksum ?? null
      })
      if (res.applied) summary.notesDownloaded++
      return
    }

    // Case B: Only Locally
    if (local && !remote) {
      if (
        local.sync_status === 'dirty' ||
        local.sync_status === 'conflict' ||
        remoteVaultCreatedThisSync
      ) {
        const created = await drive.createFile(
          noteFilename(local.id),
          JSON.stringify(local.document)
        )
        await repo.applySyncWrite(local.document, {
          mode: 'upload',
          expectedSnapshot: local.document,
          skipSnapshot: true,
          sync_status: 'synced',
          drive_file_id: created.id,
          base_md5: created.md5Checksum ?? null
        })
        summary.notesUploaded++
      } else if (local.deleted_at === null && !local.pending_soft_delete) {
        // Remote vault existed, but this synced note is missing on Drive -> move to Trash
        // instead of permanent deletion so revisions and recovery remain intact.
        let updatedDocument: EncryptedNoteDocument | null = null
        if (vaultKey) {
          try {
            const payload = await decryptNote(vaultKey, local.document)
            updatedDocument = await encryptNote(activeVaultId, vaultKey, local.id, payload, {
              created_at: local.document.created_at,
              updated_at: nowIso,
              deleted_at: nowIso
            })
          } catch {
            updatedDocument = null
          }
        }
        if (updatedDocument) {
          const deleted = await repo.softDeleteNote(local.id, updatedDocument, {
            expectedSnapshot: local.document,
            sync_status: 'synced',
            drive_file_id: null,
            base_md5: null
          })
          if (deleted) summary.notesDeletedLocally++
        } else {
          // Locked (or undecryptable): defer soft-delete via flag so document.deleted_at
          // and record.deleted_at never diverge.
          const marked = await repo.markPendingSoftDelete(local.id, {
            expectedSnapshot: local.document,
            drive_file_id: null,
            base_md5: null
          })
          if (marked) summary.notesDeletedLocally++
        }
      }
      return
    }

    // Case C: Present on BOTH Local and Remote
    if (local && remote) {
      const overwriteUntrustedRemoteWithLocal = async (): Promise<void> => {
        if (local.document.schema_version !== NOTE_SCHEMA_VERSION || !vaultKey) {
          return
        }
        try {
          await decryptNote(vaultKey, local.document)
        } catch {
          return
        }
        const updated = await drive.updateFile(remote.id, JSON.stringify(local.document))
        await repo.applySyncWrite(local.document, {
          mode: 'upload',
          expectedSnapshot: local.document,
          skipSnapshot: true,
          sync_status: 'synced',
          drive_file_id: updated.id,
          base_md5: updated.md5Checksum ?? null
        })
        summary.notesUploaded++
      }

      const remoteUnchanged =
        Boolean(local.base_md5) &&
        Boolean(remote.md5Checksum) &&
        remote.md5Checksum === local.base_md5

      if (local.sync_status === 'synced') {
        if (remoteUnchanged) {
          return
        }
        // Locked, there is no telling whether it is genuine: this one waits until it is unlocked
        if (!vaultKey) return
        const trusted = await isTrustedNote(
          parseJsonStrict(await drive.downloadFile(remote.id)),
          noteId
        )
        if (!trusted) {
          summary.remoteInvalid.push(noteId)
          await overwriteUntrustedRemoteWithLocal()
          return
        }
        const parsed = trusted.note
        const res = await repo.applySyncWrite(parsed, {
          mode: 'download',
          expectedSnapshot: local.document,
          snapshotReason: 'before_remote_update',
          skipSnapshot: await hasSameText(local.document, parsed),
          sync_status: 'synced',
          drive_file_id: remote.id,
          base_md5: remote.md5Checksum ?? null
        })
        if (res.applied) summary.notesDownloaded++
      } else {
        if (remoteUnchanged) {
          const updated = await drive.updateFile(remote.id, JSON.stringify(local.document))
          await repo.applySyncWrite(local.document, {
            mode: 'upload',
            expectedSnapshot: local.document,
            skipSnapshot: true,
            sync_status: 'synced',
            drive_file_id: updated.id,
            base_md5: updated.md5Checksum ?? null
          })
          summary.notesUploaded++
        } else {
          // TRUE CONFLICT: both local and remote changed since base_md5!
          const trusted = await isTrustedNote(
            parseJsonStrict(await drive.downloadFile(remote.id)),
            noteId
          )
          if (!trusted) {
            summary.remoteInvalid.push(noteId)
            await overwriteUntrustedRemoteWithLocal()
            return
          }
          const parsedRemote = trusted.note

          // Only the position changed here, so the text on this device is the old synced text:
          // take the other device's version instead of keeping a needless conflict copy
          if (vaultKey && local.moved_only && local.deleted_at === null) {
            const res = await repo.applySyncWrite(parsedRemote, {
              mode: 'download',
              expectedSnapshot: local.document,
              snapshotReason: 'before_remote_update',
              skipSnapshot: await hasSameText(local.document, parsedRemote),
              sync_status: 'synced',
              drive_file_id: remote.id,
              base_md5: remote.md5Checksum ?? null
            })
            if (res.applied) summary.notesDownloaded++
            return
          }

          if (!vaultKey) {
            await repo.applySyncWrite(local.document, {
              mode: 'download',
              expectedSnapshot: local.document,
              skipSnapshot: true,
              sync_status: 'conflict',
              drive_file_id: remote.id,
              base_md5: local.base_md5
            })
            summary.pendingConflictsWhileLocked++
            return
          }

          let localPayload = null
          let remotePayload = null
          try {
            localPayload = await decryptNote(vaultKey, local.document)
            remotePayload = await decryptNote(vaultKey, parsedRemote)
          } catch {
            // Fallback safely
          }

          if (
            localPayload &&
            remotePayload &&
            localPayload.title === remotePayload.title &&
            localPayload.content === remotePayload.content &&
            Boolean(localPayload.pinned) === Boolean(remotePayload.pinned) &&
            local.document.deleted_at === parsedRemote.deleted_at
          ) {
            await repo.applySyncWrite(parsedRemote, {
              mode: 'download',
              expectedSnapshot: local.document,
              skipSnapshot: true,
              sync_status: 'synced',
              drive_file_id: remote.id,
              base_md5: remote.md5Checksum ?? null
            })
            return
          }

          // 1. Adopt remote version on original note_id (snapshotting local in note_revisions)
          const adoptRes = await repo.applySyncWrite(parsedRemote, {
            mode: 'download',
            expectedSnapshot: local.document,
            snapshotReason: 'before_remote_update',
            sync_status: 'synced',
            drive_file_id: remote.id,
            base_md5: remote.md5Checksum ?? null
          })
          if (!adoptRes.applied) {
            // Local was edited again while downloading remote; keep newest local edit dirty
            return
          }
          summary.notesDownloaded++

          // 2. Preserve local edit as a brand-new Conflict Copy note & upload to Drive
          if (localPayload) {
            const conflictId = globalThis.crypto.randomUUID()
            const conflictDoc: EncryptedNoteDocument = await encryptNote(
              activeVaultId,
              vaultKey,
              conflictId,
              {
                title: `[競合 ${stamp}] ${localPayload.title || '無題'}`,
                content: localPayload.content,
                pinned: localPayload.pinned,
                // Right below the note it was split from
                order:
                  orderOf({
                    order: remotePayload?.order,
                    created_at: parsedRemote.created_at
                  }) - 1
              },
              {
                created_at: local.document.created_at,
                updated_at: nowIso,
                deleted_at: null
              }
            )
            const createdConflict = await drive.createFile(
              noteFilename(conflictId),
              JSON.stringify(conflictDoc)
            )
            await repo.saveNote(conflictDoc, {
              skipSnapshot: true,
              sync_status: 'synced',
              drive_file_id: createdConflict.id,
              base_md5: createdConflict.md5Checksum ?? null
            })
            summary.conflictCopiesCreated++
            summary.notesUploaded++
          }
        }
      }
    }
  })

  // Step 4: Auto-purge soft-deleted notes older than 30 days
  // Only when unlocked, and only where the deletion date is authenticated (see trash.ts)
  for (const note of vaultKey ? await findExpiredTrash(repo, vaultKey, nowDate) : []) {
    if (note.drive_file_id) {
      try {
        await drive.deleteFile(note.drive_file_id)
      } catch {
        await repo.queuePendingRemoteDelete(note.id, note.drive_file_id)
      }
    }
    await repo.permanentlyDeleteNote(note.id)
    summary.trashedPurged++
  }

  await repo.setAppMeta('last_sync_at', nowIso)
  return summary
}

/**
 * Safely wipe Kagero cloud files (note_*.json and vault.json) from Google Drive appDataFolder
 * ONLY when remote vault.json still matches expectedRemoteVaultId.
 * Deletes note_*.json files FIRST and vault.json LAST so partial failures remain retryable
 * and never leave mixed-vault states. Non-Kagero files are untouched.
 */
export async function wipeCloudAppDataForVault(
  drive: GoogleDriveClient,
  expectedRemoteVaultId: string
): Promise<{ deletedNotes: number; deletedVaultFiles: number }> {
  const remoteFiles = await drive.listAppDataFiles()
  const vaultFiles = remoteFiles.filter((f) => f.name === VAULT_FILENAME)
  const noteFiles = remoteFiles.filter((f) => extractNoteIdFromFilename(f.name) !== null)

  if (vaultFiles.length === 0) {
    throw new Error(
      t('Google Driveに消すデータが見つかりませんでした。もう一度同期して、確かめてください。')
    )
  }

  for (const vf of vaultFiles) {
    const raw = await drive.downloadFile(vf.id)
    const parsed = parseJsonStrict(raw)
    if (!validateVaultDocument(parsed) || parsed.vault_id !== expectedRemoteVaultId) {
      throw new Error(
        t(
          '途中でGoogle Driveのデータが変わったため、消すのをやめました。もう一度同期して、確かめてください。'
        )
      )
    }
  }

  await runWithConcurrency(noteFiles, SYNC_CONCURRENCY, async (file) => {
    await drive.deleteFile(file.id)
  })

  for (const vf of vaultFiles) {
    await drive.deleteFile(vf.id)
  }

  return {
    deletedNotes: noteFiles.length,
    deletedVaultFiles: vaultFiles.length
  }
}
