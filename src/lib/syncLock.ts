import { t } from '@/i18n'

const LOCK_NAME = 'kagero-drive-sync'
const WAIT_TIMEOUT_MS = 30_000

/** Another tab kept the lock for the whole wait, so nothing was started. */
export class SyncLockTimeoutError extends Error {
  constructor() {
    super(t('Kageroを開いている別のタブが同期中です。終わってから、もう一度お試しください。'))
    this.name = 'SyncLockTimeoutError'
  }
}

/**
 * Runs `task` while no other tab of this browser is syncing (Web Locks API).
 *
 * All tabs share one IndexedDB and one Drive folder. Overlapping syncs can create vault.json
 * twice, and can take a note the other tab has just uploaded for one deleted elsewhere.
 * A second tab waits rather than skips, so an edit made meanwhile is still sent. The browser
 * releases the lock by itself when a tab is closed or crashes.
 */
export async function withSyncLock<T>(
  task: () => Promise<T>,
  waitTimeoutMs = WAIT_TIMEOUT_MS
): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  if (!locks) return await task()

  const controller = new AbortController()
  const timer = globalThis.setTimeout(() => controller.abort(), waitTimeoutMs)
  let acquired = false
  try {
    return await locks.request(LOCK_NAME, { signal: controller.signal }, async () => {
      acquired = true
      globalThis.clearTimeout(timer)
      return await task()
    })
  } catch (err) {
    if (!acquired && controller.signal.aborted) throw new SyncLockTimeoutError()
    throw err
  } finally {
    globalThis.clearTimeout(timer)
  }
}
