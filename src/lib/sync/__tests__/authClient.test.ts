import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  checkGoogleConnectionStatus,
  clearCachedAccessToken,
  disconnectGoogleDrive,
  getValidGoogleAccessToken
} from '../authClient'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const token = (access_token: string) => json({ access_token, expires_in: 3600 })
const online = (value: boolean) =>
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value) as unknown

describe('Google token', () => {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()

  beforeEach(() => {
    vi.useFakeTimers()
    clearCachedAccessToken()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    online(true)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('is fetched once, kept, and renewed two minutes before it runs out', async () => {
    fetchMock.mockResolvedValueOnce(token('first')).mockResolvedValueOnce(token('second'))
    expect(await getValidGoogleAccessToken()).toBe('first')
    vi.advanceTimersByTime(57 * 60_000)
    expect(await getValidGoogleAccessToken()).toBe('first')
    vi.advanceTimersByTime(60_000)
    expect(await getValidGoogleAccessToken()).toBe('second')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('is asked for once when several requests need it at the same time', async () => {
    fetchMock.mockResolvedValueOnce(token('shared'))
    const both = await Promise.all([getValidGoogleAccessToken(), getValidGoogleAccessToken()])
    expect(both).toEqual(['shared', 'shared'])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('is renewed when asked, and forgotten when disconnecting', async () => {
    fetchMock
      .mockResolvedValueOnce(token('one'))
      .mockResolvedValueOnce(token('two'))
      .mockRejectedValueOnce(new TypeError('offline')) // disconnecting must not fail for this
      .mockResolvedValueOnce(json({ error: 'reauth_required' }, 401))
    await getValidGoogleAccessToken()
    expect(await getValidGoogleAccessToken(true)).toBe('two')
    await disconnectGoogleDrive()
    await expect(getValidGoogleAccessToken()).rejects.toMatchObject({ code: 'REAUTH_REQUIRED' })
  })

  it('says why it could not be had', async () => {
    fetchMock.mockResolvedValueOnce(json({}, 502))
    await expect(getValidGoogleAccessToken()).rejects.toMatchObject({ code: 'SERVER_ERROR' })
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(getValidGoogleAccessToken()).rejects.toMatchObject({ code: 'OFFLINE' })

    fetchMock.mockClear()
    online(false)
    await expect(getValidGoogleAccessToken()).rejects.toMatchObject({ code: 'OFFLINE' })
    expect(await checkGoogleConnectionStatus()).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reports the connection, and takes any failure as not connected', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ connected: true }))
      .mockResolvedValueOnce(json({}, 500))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    expect(await checkGoogleConnectionStatus()).toBe(true)
    expect(await checkGoogleConnectionStatus()).toBe(false)
    expect(await checkGoogleConnectionStatus()).toBe(false)
  })
})
