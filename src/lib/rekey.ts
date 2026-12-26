import { t } from '@/i18n'
import {
  decryptNote,
  type EncryptedNoteDocument,
  encryptNote,
  type VaultDocument
} from '@/lib/crypto'
import { type createNoteRepository, noteRepository as defaultRepo } from '@/lib/db'

const ATTEMPTS = 5

/**
 * Moves everything on this device to a new vault with a new key. Changing the master password only
 * wraps the same key anew, so whoever once had the key could still read what is written later.
 * Nothing is written until all of it is encrypted again, and then all at once; if a note was saved
 * meanwhile, it starts over. Returns how many notes there are.
 */
export async function rekeyVault(
  oldKey: CryptoKey,
  next: { vault: VaultDocument; vaultKey: CryptoKey },
  repo: ReturnType<typeof createNoteRepository> = defaultRepo
): Promise<number> {
  const again = async (document: EncryptedNoteDocument) =>
    await encryptNote(
      next.vault.vault_id,
      next.vaultKey,
      document.id,
      await decryptNote(oldKey, document),
      document
    )

  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const before = await repo.listNotes({ includeDeleted: true })
    const notes: EncryptedNoteDocument[] = []
    let unreadable = 0
    for (const { document } of before) {
      try {
        notes.push(await again(document))
      } catch {
        unreadable++
      }
    }
    if (unreadable > 0) {
      throw new Error(
        t(
          '開けないメモが{0}件あるので、作り直せませんでした。そのメモを完全に消してから、やり直してください。',
          unreadable
        )
      )
    }

    const revisions = []
    for (const { rev_id: _, ...revision } of await repo.listAllRevisions()) {
      try {
        revisions.push({ ...revision, document: await again(revision.document) })
      } catch {
        // Could not be read before either, and is not shown anywhere
      }
    }

    const documents = before.map((note) => note.document)
    if (await repo.replaceIfUnchanged(documents, { vault: next.vault, notes, revisions })) {
      return notes.length
    }
  }
  throw new Error(
    t('途中でデータが変わったため、変更できませんでした。最初からやり直してください。')
  )
}
