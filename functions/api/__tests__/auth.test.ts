// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { createAuthApp, type Env } from '../[[route]]'
import { sealCookiePayload, unsealCookiePayload } from '../cookieCrypto'

const TEST_SECRET = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)))

const TEST_ENV: Env = {
  GOOGLE_CLIENT_ID: 'test-client-id.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'test-client-secret',
  COOKIE_ENCRYPTION_KEY: TEST_SECRET,
  APP_ORIGIN: 'https://kagero.example.com'
}

function extractCookieValue(setCookieHeader: string | null, name: string): string | null {
  if (!setCookieHeader) return null
  const match = setCookieHeader.match(new RegExp(`${name}=([^;]+)`))
  return match?.[1] ?? null
}

describe('stateless cookie crypto', () => {
  it('seals and unseals payloads bound to cookie name via AAD', async () => {
    const sealed = await sealCookiePayload('kg_rt', { refresh_token: 'rt-123' }, TEST_SECRET)
    const opened = await unsealCookiePayload<{ refresh_token: string }>(
      'kg_rt',
      sealed,
      TEST_SECRET
    )
    expect(opened).toEqual({ refresh_token: 'rt-123' })

    // Swapping cookie name must fail AAD verification
    const wrongName = await unsealCookiePayload('kg_pkce', sealed, TEST_SECRET)
    expect(wrongName).toBeNull()
  })
})

describe('stateless Google OAuth proxy (/api/auth/*)', () => {
  it('initiates PKCE login redirect and sets HttpOnly Secure PKCE cookie', async () => {
    const app = createAuthApp()
    const res = await app.request('https://kagero.example.com/api/auth/login', {}, TEST_ENV)

    expect(res.status).toBe(302)
    const location = res.headers.get('Location') || ''
    expect(location).toContain('https://accounts.google.com/o/oauth2/v2/auth')
    expect(location).toContain('drive.appdata')
    expect(location).toContain('code_challenge_method=S256')
    expect(location).toContain('access_type=offline')

    const setCookie = res.headers.get('Set-Cookie') || ''
    expect(setCookie).toContain('kg_pkce=')
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('Secure')
  })

  it('rejects callback with mismatched state', async () => {
    const app = createAuthApp()
    const sealedPkce = await sealCookiePayload(
      'kg_pkce',
      { state: 'expected-state', code_verifier: 'verifier-123', exp: Date.now() + 60_000 },
      TEST_SECRET
    )

    const res = await app.request(
      'https://kagero.example.com/api/auth/callback?code=abc&state=forged-state',
      { headers: { Cookie: `kg_pkce=${sealedPkce}` } },
      TEST_ENV
    )

    expect(res.status).toBe(302)
    expect(res.headers.get('Location')).toBe('https://kagero.example.com/?auth_error=invalid_state')
  })

  it('exchanges code on callback, seals refresh_token into HttpOnly cookie, and reports status=connected', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          access_token: 'ya29.initial',
          refresh_token: '1//secret-refresh-token',
          expires_in: 3600
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    )

    const app = createAuthApp(mockFetch)
    const sealedPkce = await sealCookiePayload(
      'kg_pkce',
      { state: 'valid-state', code_verifier: 'verifier-xyz', exp: Date.now() + 60_000 },
      TEST_SECRET
    )

    const cbRes = await app.request(
      'https://kagero.example.com/api/auth/callback?code=auth-code-1&state=valid-state',
      { headers: { Cookie: `kg_pkce=${sealedPkce}` } },
      TEST_ENV
    )

    expect(cbRes.status).toBe(302)
    expect(cbRes.headers.get('Location')).toBe('https://kagero.example.com/?auth=connected')

    const rtCookie = extractCookieValue(cbRes.headers.get('Set-Cookie'), 'kg_rt')
    expect(rtCookie).not.toBeNull()
    expect(rtCookie).not.toContain('secret-refresh-token') // must be encrypted!

    // Check /api/auth/status recognizes sealed cookie
    const statusRes = await app.request(
      'https://kagero.example.com/api/auth/status',
      { headers: { Cookie: `kg_rt=${rtCookie}` } },
      TEST_ENV
    )
    expect(await statusRes.json()).toEqual({ connected: true })
  })

  it('enforces Origin and X-Requested-With on POST /api/auth/refresh and refreshes token', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ access_token: 'ya29.fresh', expires_in: 3599 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    )

    const app = createAuthApp(mockFetch)
    const sealedRt = await sealCookiePayload(
      'kg_rt',
      { refresh_token: '1//my-refresh-token', exp: Date.now() + 60_000 },
      TEST_SECRET
    )

    // Missing Origin / CSRF header -> 403
    const forbidden = await app.request(
      'https://kagero.example.com/api/auth/refresh',
      { method: 'POST', headers: { Cookie: `kg_rt=${sealedRt}` } },
      TEST_ENV
    )
    expect(forbidden.status).toBe(403)

    // Valid Origin + CSRF header -> 200 fresh token
    const okRes = await app.request(
      'https://kagero.example.com/api/auth/refresh',
      {
        method: 'POST',
        headers: {
          Origin: 'https://kagero.example.com',
          'X-Requested-With': 'kagero-notes',
          Cookie: `kg_rt=${sealedRt}`
        }
      },
      TEST_ENV
    )
    expect(okRes.status).toBe(200)
    expect(okRes.headers.get('Cache-Control')).toBe('no-store')
    expect(await okRes.json()).toEqual({ access_token: 'ya29.fresh', expires_in: 3599 })
  })

  it('clears refresh cookie and returns 401 reauth_required on Google invalid_grant', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 })
      )

    const app = createAuthApp(mockFetch)
    const sealedRt = await sealCookiePayload(
      'kg_rt',
      { refresh_token: '1//revoked', exp: Date.now() + 60_000 },
      TEST_SECRET
    )

    const res = await app.request(
      'https://kagero.example.com/api/auth/refresh',
      {
        method: 'POST',
        headers: {
          Origin: 'https://kagero.example.com',
          'X-Requested-With': 'kagero-notes',
          Cookie: `kg_rt=${sealedRt}`
        }
      },
      TEST_ENV
    )

    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'reauth_required' })
    expect(res.headers.get('Set-Cookie')).toContain('Max-Age=0')
  })

  it('revokes token and clears cookie on POST /api/auth/logout', async () => {
    const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response('', { status: 200 }))
    const app = createAuthApp(mockFetch)
    const sealedRt = await sealCookiePayload(
      'kg_rt',
      { refresh_token: '1//bye', exp: Date.now() + 60_000 },
      TEST_SECRET
    )

    const res = await app.request(
      'https://kagero.example.com/api/auth/logout',
      {
        method: 'POST',
        headers: {
          Origin: 'https://kagero.example.com',
          'X-Requested-With': 'kagero-notes',
          Cookie: `kg_rt=${sealedRt}`
        }
      },
      TEST_ENV
    )

    expect(res.status).toBe(200)
    expect(mockFetch).toHaveBeenCalledWith(
      'https://oauth2.googleapis.com/revoke',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'Content-Type': 'application/x-www-form-urlencoded'
        })
      })
    )
    const callInit = mockFetch.mock.calls[0]?.[1]
    expect(String(callInit?.body)).toBe('token=1%2F%2Fbye')
    expect(res.headers.get('Set-Cookie')).toContain('Max-Age=0')
  })

  it('preserves refresh cookie on non-invalid_grant 400 (e.g. invalid_client misconfig) and returns 502', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'invalid_client' }), { status: 400 })
      )
    const app = createAuthApp(mockFetch)
    const sealedRt = await sealCookiePayload(
      'kg_rt',
      { refresh_token: '1//still-valid', exp: Date.now() + 60_000 },
      TEST_SECRET
    )

    const res = await app.request(
      'https://kagero.example.com/api/auth/refresh',
      {
        method: 'POST',
        headers: {
          Origin: 'https://kagero.example.com',
          'X-Requested-With': 'kagero-notes',
          Cookie: `kg_rt=${sealedRt}`
        }
      },
      TEST_ENV
    )

    expect(res.status).toBe(502)
    expect(res.headers.get('Set-Cookie')).toBeNull()
  })

  it('P1-1: preserves refresh cookie on HTTP 401 invalid_client and returns 502', async () => {
    const mockFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'invalid_client' }), { status: 401 })
      )
    const app = createAuthApp(mockFetch)
    const sealedRt = await sealCookiePayload(
      'kg_rt',
      { refresh_token: '1//still-valid', exp: Date.now() + 60_000 },
      TEST_SECRET
    )

    const res = await app.request(
      'https://kagero.example.com/api/auth/refresh',
      {
        method: 'POST',
        headers: {
          Origin: 'https://kagero.example.com',
          'X-Requested-With': 'kagero-notes',
          Cookie: `kg_rt=${sealedRt}`
        }
      },
      TEST_ENV
    )

    expect(res.status).toBe(502)
    expect(res.headers.get('Set-Cookie')).toBeNull()
  })

  it('comes back to the app with a reason when required env vars are missing', async () => {
    for (const path of ['login', 'callback']) {
      const res = await createAuthApp().request(
        `https://kagero.example.com/api/auth/${path}`,
        {},
        {}
      )
      expect(res.status).toBe(302)
      expect(res.headers.get('Location')).toBe('/?auth_error=server_misconfigured')
    }
  })

  it('M-3: rejects expired sealed PKCE and refresh cookies server-side and sets secure attributes on deleteCookie', async () => {
    const app = createAuthApp()

    const expiredPkce = await sealCookiePayload(
      'kg_pkce',
      { state: 'valid-state', code_verifier: 'verifier-xyz', exp: Date.now() - 1000 },
      TEST_SECRET
    )
    const cbRes = await app.request(
      'https://kagero.example.com/api/auth/callback?code=abc&state=valid-state',
      { headers: { Cookie: `kg_pkce=${expiredPkce}` } },
      TEST_ENV
    )
    expect(cbRes.status).toBe(302)
    expect(cbRes.headers.get('Location')).toBe(
      'https://kagero.example.com/?auth_error=invalid_state'
    )
    const delPkceCookie = cbRes.headers.get('Set-Cookie') || ''
    expect(delPkceCookie).toContain('Max-Age=0')
    expect(delPkceCookie).toContain('HttpOnly')
    expect(delPkceCookie).toContain('Secure')
    expect(delPkceCookie).toContain('SameSite=Lax')

    const expiredRt = await sealCookiePayload(
      'kg_rt',
      { refresh_token: '1//expired', exp: Date.now() - 1000 },
      TEST_SECRET
    )
    const missingExpRt = await sealCookiePayload(
      'kg_rt',
      { refresh_token: '1//legacy-no-exp' },
      TEST_SECRET
    )

    for (const badCookie of [expiredRt, missingExpRt]) {
      const statusRes = await app.request(
        'https://kagero.example.com/api/auth/status',
        { headers: { Cookie: `kg_rt=${badCookie}` } },
        TEST_ENV
      )
      expect(await statusRes.json()).toEqual({ connected: false })

      const refreshRes = await app.request(
        'https://kagero.example.com/api/auth/refresh',
        {
          method: 'POST',
          headers: {
            Origin: 'https://kagero.example.com',
            'X-Requested-With': 'kagero-notes',
            Cookie: `kg_rt=${badCookie}`
          }
        },
        TEST_ENV
      )
      expect(refreshRes.status).toBe(401)
      expect(await refreshRes.json()).toEqual({ error: 'reauth_required' })
      expect(refreshRes.headers.get('Set-Cookie')).toContain('Max-Age=0')
    }
  })

  it('L-2: sanitizes unallowed OAuth error query parameters on callback', async () => {
    const app = createAuthApp()

    const spoofedRes = await app.request(
      'https://kagero.example.com/api/auth/callback?error=spoofed_text',
      {},
      TEST_ENV
    )
    expect(spoofedRes.status).toBe(302)
    expect(spoofedRes.headers.get('Location')).toBe(
      'https://kagero.example.com/?auth_error=oauth_error'
    )

    const allowedRes = await app.request(
      'https://kagero.example.com/api/auth/callback?error=access_denied',
      {},
      TEST_ENV
    )
    expect(allowedRes.status).toBe(302)
    expect(allowedRes.headers.get('Location')).toBe(
      'https://kagero.example.com/?auth_error=access_denied'
    )
  })
})
