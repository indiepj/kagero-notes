import { t } from '@/i18n'
import { usageMark } from '@/lib/usage'

type AuthSessionErrorCode = 'REAUTH_REQUIRED' | 'OFFLINE' | 'SERVER_ERROR'

export class AuthSessionError extends Error {
  readonly code: AuthSessionErrorCode

  constructor(code: AuthSessionErrorCode, message: string) {
    super(message)
    this.name = 'AuthSessionError'
    this.code = code
  }
}

const EXPIRY_SAFETY_BUFFER_MS = 2 * 60 * 1000 // Refresh 2 minutes early

let cachedAccessToken: string | null = null
let tokenExpiresAt = 0
let inflightRefresh: Promise<string> | null = null

export function clearCachedAccessToken(): void {
  cachedAccessToken = null
  tokenExpiresAt = 0
}

/** With `count`, this request also carries what is needed to count the devices in use */
export async function checkGoogleConnectionStatus(options?: { count?: boolean }): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false
  }
  try {
    const usage = options?.count ? usageMark() : null
    const res = await fetch('/api/auth/status', {
      credentials: 'same-origin',
      cache: 'no-store',
      ...(usage && { headers: { 'X-Kagero-Usage': usage.header } })
    })
    if (!res.ok) return false
    usage?.counted()
    const data = (await res.json()) as { connected?: boolean }
    return Boolean(data.connected)
  } catch {
    return false
  }
}

export async function getValidGoogleAccessToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedAccessToken && Date.now() < tokenExpiresAt) {
    return cachedAccessToken
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new AuthSessionError('OFFLINE', t('オフラインなので、Google Driveにつなげません。'))
  }

  if (inflightRefresh) {
    return inflightRefresh
  }

  inflightRefresh = (async () => {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
          'X-Requested-With': 'kagero-notes'
        }
      })

      if (res.status === 401 || res.status === 403) {
        clearCachedAccessToken()
        throw new AuthSessionError(
          'REAUTH_REQUIRED',
          t('Google Driveとの接続が切れました。つなぎ直してください。')
        )
      }

      if (!res.ok) {
        throw new AuthSessionError(
          'SERVER_ERROR',
          t('Google Driveにつなげませんでした（{0}）。', res.status)
        )
      }

      const data = (await res.json()) as { access_token: string; expires_in: number }
      cachedAccessToken = data.access_token
      tokenExpiresAt =
        Date.now() + Math.max(60_000, data.expires_in * 1000 - EXPIRY_SAFETY_BUFFER_MS)
      return cachedAccessToken
    } catch (err) {
      if (err instanceof AuthSessionError) throw err
      throw new AuthSessionError(
        'OFFLINE',
        t('Google Driveにつなげませんでした。通信を確かめてください。')
      )
    } finally {
      inflightRefresh = null
    }
  })()

  return inflightRefresh
}

export function startGoogleLogin(): void {
  window.location.assign('/api/auth/login')
}

export async function disconnectGoogleDrive(): Promise<void> {
  clearCachedAccessToken()
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'kagero-notes'
      }
    })
  } catch {
    // Best effort if offline
  }
}
