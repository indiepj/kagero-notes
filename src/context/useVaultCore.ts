import { useCallback, useRef, useState } from 'react'
import { t } from '@/i18n'
import { checkVaultSeal, sealVault, type VaultDocument } from '@/lib/crypto'
import { applyPendingSoftDeletes, noteRepository } from '@/lib/db'
import { type DecryptedNote, decryptRecord } from '@/lib/decryptedNote'
import { purgeExpiredTrash } from '@/lib/trash'
import { useToast } from './ToastContext'

/** What every part of the vault shares: the key, the notes it opened, and how to read them again */
export function useVaultCore() {
  const { showWarning } = useToast()
  const [vaultDoc, setVaultDoc] = useState<VaultDocument | null>(null)
  const [vaultKey, setVaultKey] = useState<CryptoKey | null>(null)
  const [allNotes, setAllNotes] = useState<DecryptedNote[]>([])
  const [dirtyCount, setDirtyCount] = useState(0)

  // For work that is still under way when the vault is locked: this is null at once. Where it is a
  // dependency of a hook, list the ref and never its .current: that would start Kagero up again
  const vaultKeyRef = useRef<CryptoKey | null>(null)
  vaultKeyRef.current = vaultKey
  const vaultDocRef = useRef<VaultDocument | null>(null)
  vaultDocRef.current = vaultDoc

  /** True if another tab gave the data here a new key. Ours opens nothing now, so lock */
  const lockIfRekeyed = useCallback(async (): Promise<boolean> => {
    const meta = await noteRepository.getVaultMeta()
    const known = vaultDocRef.current
    if (!meta || !known || meta.vault.vault_id === known.vault_id) return false
    vaultKeyRef.current = null
    setVaultKey(null)
    setAllNotes([])
    setVaultDoc(meta.vault)
    return true
  }, [])

  const refreshDirtyCount = useCallback(async () => {
    const count = await noteRepository.countDirtyItems()
    setDirtyCount(count)
  }, [])

  const loadDecryptedNotes = useCallback(
    async (key: CryptoKey) => {
      const records = await noteRepository.listNotes({ includeDeleted: true })
      const decrypted = await Promise.all(records.map((r) => decryptRecord(key, r)))
      setAllNotes(decrypted)
      await refreshDirtyCount()
    },
    [refreshDirtyCount]
  )

  const runPostUnlockTasks = useCallback(
    async (key: CryptoKey) => {
      try {
        const meta = await noteRepository.getVaultMeta()
        const seal = meta ? await checkVaultSeal(meta.vault, key) : 'valid'
        if (meta && seal === 'missing') {
          // From before there were seals. This key opened it, so it is ours to vouch for
          const vault = await sealVault(meta.vault, key)
          await noteRepository.saveVaultMeta(vault, { dirty: true })
          setVaultDoc(vault)
          await refreshDirtyCount()
        } else if (seal === 'invalid') {
          showWarning(
            t('暗号鍵のファイルが書き換えられたおそれがあります'),
            t(
              'メモは開けています。設定の「緊急用リカバリーキー」で、新しい緊急用リカバリーキーに切り替えてください。'
            )
          )
        }
        const pendingDeleted = await applyPendingSoftDeletes(key)
        if (pendingDeleted > 0) {
          await loadDecryptedNotes(key)
          showWarning(
            t('Google Driveから消えていたメモ{0}件を、ゴミ箱へ移しました', pendingDeleted),
            t('要るメモなら、ゴミ箱から元に戻してください。')
          )
        }
        // With or without sync: the trash says notes are gone after 30 days
        if ((await purgeExpiredTrash(key)) > 0) {
          await loadDecryptedNotes(key)
          await refreshDirtyCount()
        }
      } catch {
        showWarning(
          t('開いたあとの片付けが途中で止まりました'),
          t('メモはそのまま使えます。次に開いたときに、自動でやり直します。')
        )
      }
    },
    [loadDecryptedNotes, refreshDirtyCount, showWarning]
  )

  return {
    vaultDoc,
    setVaultDoc,
    vaultKey,
    setVaultKey,
    vaultKeyRef,
    vaultDocRef,
    lockIfRekeyed,
    allNotes,
    setAllNotes,
    dirtyCount,
    setDirtyCount,
    refreshDirtyCount,
    loadDecryptedNotes,
    runPostUnlockTasks
  }
}

export type VaultCore = ReturnType<typeof useVaultCore>
