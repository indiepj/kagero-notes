import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SyncLockTimeoutError, withSyncLock } from '../syncLock'
import { createFakeLocks } from './fakeLocks'

const tick = () => new Promise((r) => setTimeout(r, 0))

describe('withSyncLock', () => {
  beforeEach(() => {
    vi.stubGlobal('navigator', { locks: createFakeLocks() })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('runs tasks from different tabs one after another', async () => {
    const log: string[] = []
    const task = (name: string) => async () => {
      log.push(`${name}:start`)
      await tick()
      log.push(`${name}:end`)
      return name
    }
    expect(await Promise.all([withSyncLock(task('a')), withSyncLock(task('b'))])).toEqual([
      'a',
      'b'
    ])
    expect(log).toEqual(['a:start', 'a:end', 'b:start', 'b:end'])
  })

  it('releases the lock and passes the error on when a task fails', async () => {
    await expect(
      withSyncLock(async () => {
        throw new Error('network down')
      })
    ).rejects.toThrow('network down')
    expect(await withSyncLock(async () => 'next')).toBe('next')
  })

  it('gives up waiting after the timeout without running the task', async () => {
    let finish = () => {}
    const first = withSyncLock(() => new Promise<void>((r) => (finish = r)))
    const task = vi.fn()
    await expect(withSyncLock(task, 10)).rejects.toBeInstanceOf(SyncLockTimeoutError)
    finish()
    await first
    expect(task).not.toHaveBeenCalled()
  })

  it('limits only the wait, not a long task that already holds the lock', async () => {
    const slow = async () => {
      await new Promise((r) => setTimeout(r, 40))
      return 'done'
    }
    expect(await withSyncLock(slow, 10)).toBe('done')
  })

  it('still runs where the browser has no Web Locks', async () => {
    vi.stubGlobal('navigator', {})
    expect(await withSyncLock(async () => 'ok')).toBe('ok')
  })
})
