import { useCallback } from 'react'
import { t } from '@/i18n'
import { saveBeforeUpdate } from '@/lib/beforeUpdate'
import { createVault, unlockVaultWithPassword, type VaultDocument } from '@/lib/crypto'
import { rekeyVault } from '@/lib/rekey'
import { withSyncLock } from '@/lib/syncLock'
import type { DriveSync } from './useDriveSync'
import type { VaultCore } from './useVaultCore'
import { RekeyCloudError } from './vaultErrors'

const BUSY_WAIT_MS = 30_000

/** Replacing the key of the vault itself, for when someone else may have it */
export function useRekey(
  { vaultDoc, vaultDocRef, setVaultDoc, setVaultKey, vaultKeyRef, loadDecryptedNotes }: VaultCore,
  { api: { googleConnected, syncNow, overwriteCloudVaultWithLocal }, clearAutoSyncTimer }: DriveSync
) {
  /** In memory only: nothing changes until commitRekey */
  const prepareRekey = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!vaultDoc) throw new Error(t('この端末にデータがありません。'))
      await unlockVaultWithPassword(vaultDoc, currentPassword)
      return await createVault(newPassword)
    },
    [vaultDoc]
  )

  const commitRekey = useCallback(
    async (next: { vault: VaultDocument; vaultKey: CryptoKey }): Promise<number> => {
      const oldKey = vaultKeyRef.current
      if (!vaultDoc || !oldKey) {
        throw new Error(t('ロックされています。開いてから、もう一度お試しください。'))
      }
      if (!(await saveBeforeUpdate())) throw new Error(t('保存できていない文字があります'))

      if (googleConnected) {
        // What other devices wrote must be here first: the data on Drive is replaced below
        let outcome = await syncNow()
        for (let waited = 0; outcome.status === 'busy' && waited < BUSY_WAIT_MS; waited += 250) {
          await new Promise((resolve) => setTimeout(resolve, 250))
          outcome = await syncNow()
        }
        if (outcome.status !== 'ok') {
          throw new Error(
            'error' in outcome ? outcome.error : t('同期できませんでした。もう一度お試しください。')
          )
        }
      }

      clearAutoSyncTimer()
      const count = await withSyncLock(() => rekeyVault(oldKey, next))
      setVaultDoc(next.vault)
      setVaultKey(next.vaultKey)
      vaultKeyRef.current = next.vaultKey
      vaultDocRef.current = next.vault
      await loadDecryptedNotes(next.vaultKey)

      if (googleConnected) {
        try {
          await overwriteCloudVaultWithLocal(vaultDoc.vault_id)
        } catch (err) {
          // Shows the way on above the list, or sends the rest
          void syncNow({ silent: true })
          throw new RekeyCloudError(
            t(
              'この端末は新しい鍵に切り替わりましたが、Google Driveの入れ替えが終わっていません。設定を閉じて、一覧の上の案内を見てください。{0}',
              err instanceof Error ? t('（原因：{0}）', err.message) : ''
            )
          )
        }
      }
      return count
    },
    [
      clearAutoSyncTimer,
      googleConnected,
      loadDecryptedNotes,
      overwriteCloudVaultWithLocal,
      setVaultDoc,
      setVaultKey,
      syncNow,
      vaultDoc,
      vaultDocRef,
      vaultKeyRef
    ]
  )

  return { prepareRekey, commitRekey }
}
