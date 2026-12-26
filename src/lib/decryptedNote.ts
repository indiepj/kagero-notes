import { t } from '@/i18n'
import { decryptNote } from '@/lib/crypto'
import type { StoredNoteRecord, SyncStatus } from '@/lib/db'
import { isValidOrder } from '@/lib/noteOrder'

export interface DecryptedNote {
  id: string
  title: string
  content: string
  pinned: boolean
  /** Position in the list, highest first. Missing on notes written before ordering existed */
  order?: number
  created_at: string
  updated_at: string
  deleted_at: string | null
  sync_status: SyncStatus
  decryptionError?: boolean
}

/** A note that cannot be read stays in the list, saying so, instead of disappearing */
export async function decryptRecord(
  vaultKey: CryptoKey,
  record: StoredNoteRecord
): Promise<DecryptedNote> {
  try {
    const payload = await decryptNote(vaultKey, record.document)
    return {
      id: record.id,
      title: payload.title,
      content: payload.content,
      pinned: Boolean(payload.pinned),
      order: isValidOrder(payload.order) ? payload.order : undefined,
      created_at: record.document.created_at,
      updated_at: record.updated_at,
      deleted_at: record.deleted_at,
      sync_status: record.sync_status
    }
  } catch {
    return {
      id: record.id,
      title: t('開けないメモ'),
      content: t('このメモは開けませんでした。データが壊れているか、暗号鍵が合いません。'),
      pinned: false,
      created_at: record.document.created_at,
      updated_at: record.updated_at,
      deleted_at: record.deleted_at,
      sync_status: record.sync_status,
      decryptionError: true
    }
  }
}
