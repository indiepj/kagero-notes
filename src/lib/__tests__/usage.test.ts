import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkGoogleConnectionStatus } from '@/lib/sync'
import { forgetUsage, isUncountedToday, isUsageCounted, setUsageCounted } from '../usage'

describe('usage count', () => {
  let zone = 'Asia/Tokyo'
  const sent: (string | null)[] = []
  let ok = true

  beforeEach(() => {
    localStorage.clear()
    zone = 'Asia/Tokyo'
    sent.length = 0
    ok = true
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T10:00:00+09:00') })
    vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(
      () => ({ timeZone: zone }) as Intl.ResolvedDateTimeFormatOptions
    )
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      sent.push(new Headers(init.headers).get('X-Kagero-Usage'))
      return new Response('{"connected":false}', { status: ok ? 200 : 500 })
    })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  const open = async (at?: string) => {
    if (at) vi.setSystemTime(new Date(at))
    await checkGoogleConnectionStatus({ count: true })
    return sent.at(-1)
  }

  it('says only whether it is the first time today, this month or ever', async () => {
    expect(await open()).toBe('launch day month new')
    expect(await open('2026-12-30T23:59:00+09:00')).toBe('launch')
    expect(isUncountedToday()).toBe(false)
    vi.setSystemTime(new Date('2026-12-31T00:01:00+09:00'))
    expect(isUncountedToday()).toBe(true)
    expect(await open()).toBe('launch day')
    expect(await open('2027-01-01T00:01:00+09:00')).toBe('launch day month')
    // A day is all that is kept
    expect({ ...localStorage }).toEqual({ kagero_usage_day: '2027-01-01' })
  })

  it('tries again when it did not arrive, and sends nothing unless asked to count', async () => {
    ok = false
    await open()
    ok = true
    expect(await open()).toBe('launch day month new')
    await checkGoogleConnectionStatus()
    expect(sent.at(-1)).toBeNull()
  })

  it('sends and keeps nothing once it is turned off', async () => {
    await open()
    setUsageCounted(false)
    expect(await open()).toBeNull()
    expect(localStorage.getItem('kagero_usage_day')).toBeNull()
    forgetUsage()
    expect(isUsageCounted()).toBe(false)
  })

  it('waits to be turned on where consent comes first, and where tracking is refused', async () => {
    for (zone of ['Europe/Berlin', 'Europe/Paris', 'Atlantic/Canary', 'Asia/Nicosia']) {
      expect(await open()).toBeNull()
    }
    for (zone of ['Europe/London', 'America/New_York', 'Asia/Tokyo', 'Atlantic/Bermuda']) {
      expect(isUsageCounted()).toBe(true)
    }
    vi.stubGlobal('navigator', { onLine: true, globalPrivacyControl: true })
    expect(await open()).toBeNull()
    setUsageCounted(true)
    expect(await open()).toBe('launch day month new')
  })
})
