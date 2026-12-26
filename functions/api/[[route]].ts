import { type Context, Hono } from 'hono'
import { handle } from 'hono/cloudflare-pages'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import {
  constantTimeStringEqual,
  generateRandomBase64Url,
  sealCookiePayload,
  sha256Base64Url,
  unsealCookiePayload
} from './cookieCrypto'
import { countUsage } from './usage'

export interface Env {
  GOOGLE_CLIENT_ID: string
  GOOGLE_CLIENT_SECRET: string
  COOKIE_ENCRYPTION_KEY: string
  APP_ORIGIN: string
  /** Only in production, see docs/usage_design.md */
  USAGE_DB?: D1Database
}

const REFRESH_COOKIE_NAME = 'kg_rt'
const PKCE_COOKIE_NAME = 'kg_pkce'
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
const REFRESH_COOKIE_MAX_AGE = 60 * 60 * 24 * 180 // 180 days
const PKCE_COOKIE_MAX_AGE = 60 * 10 // 10 minutes
const ALLOWED_OAUTH_ERRORS = new Set([
  'access_denied',
  'invalid_request',
  'unauthorized_client',
  'unsupported_response_type',
  'invalid_scope',
  'server_error',
  'temporarily_unavailable'
])

interface PkceCookieData {
  state: string
  code_verifier: string
  exp: number
}

interface RefreshCookieData {
  refresh_token: string
  exp: number
}

function isSecureOrigin(origin: string): boolean {
  return origin.startsWith('https://')
}

function isUnexpired(exp: unknown): boolean {
  return typeof exp === 'number' && Number.isFinite(exp) && Date.now() < exp
}

function authCookieOptions(origin: string, maxAge?: number) {
  return {
    httpOnly: true,
    secure: isSecureOrigin(origin),
    sameSite: 'Lax' as const,
    path: '/api/auth',
    ...(maxAge !== undefined ? { maxAge } : {})
  }
}

function setNoStore(c: Context) {
  c.header('Cache-Control', 'no-store')
  c.header('Pragma', 'no-cache')
}

function hasRequiredEnv(env: Partial<Env> | undefined): env is Env {
  return Boolean(
    env?.GOOGLE_CLIENT_ID &&
      env?.GOOGLE_CLIENT_SECRET &&
      env?.COOKIE_ENCRYPTION_KEY &&
      env?.APP_ORIGIN
  )
}

function validateCsrfAndOrigin(c: Context<{ Bindings: Env }>): boolean {
  const origin = c.req.header('Origin')
  const requestedWith = c.req.header('X-Requested-With')
  const expectedOrigin = c.env.APP_ORIGIN?.replace(/\/$/, '')

  if (!origin || !expectedOrigin || origin !== expectedOrigin) {
    return false
  }
  if (requestedWith !== 'kagero-notes') {
    return false
  }
  return true
}

export function createAuthApp(fetchImpl: typeof fetch = fetch) {
  const app = new Hono<{ Bindings: Env }>().basePath('/api')

  app.get('/health', (c) => {
    setNoStore(c)
    return c.json({ ok: true })
  })

  app.get('/auth/status', async (c) => {
    setNoStore(c)
    if (!hasRequiredEnv(c.env)) {
      return c.json({ connected: false, error: 'server_misconfigured' }, 500)
    }
    const sealed = getCookie(c, REFRESH_COOKIE_NAME)
    const data = await unsealCookiePayload<RefreshCookieData>(
      REFRESH_COOKIE_NAME,
      sealed,
      c.env.COOKIE_ENCRYPTION_KEY
    )
    const connected = Boolean(data?.refresh_token && isUnexpired(data.exp))

    // A count that fails must not keep anyone from their notes
    const counting = countUsage(c.env.USAGE_DB, c.req.header('X-Kagero-Usage'), connected).catch(
      () => {}
    )
    if (c.env.USAGE_DB) c.executionCtx.waitUntil(counting)
    return c.json({ connected })
  })

  app.get('/auth/login', async (c) => {
    setNoStore(c)
    if (!hasRequiredEnv(c.env)) {
      return c.redirect('/?auth_error=server_misconfigured', 302)
    }
    const origin = c.env.APP_ORIGIN.replace(/\/$/, '')
    const state = generateRandomBase64Url(24)
    const codeVerifier = generateRandomBase64Url(32)
    const codeChallenge = await sha256Base64Url(codeVerifier)

    const sealedPkce = await sealCookiePayload(
      PKCE_COOKIE_NAME,
      {
        state,
        code_verifier: codeVerifier,
        exp: Date.now() + PKCE_COOKIE_MAX_AGE * 1000
      } satisfies PkceCookieData,
      c.env.COOKIE_ENCRYPTION_KEY
    )

    setCookie(c, PKCE_COOKIE_NAME, sealedPkce, authCookieOptions(origin, PKCE_COOKIE_MAX_AGE))

    const params = new URLSearchParams({
      client_id: c.env.GOOGLE_CLIENT_ID,
      redirect_uri: `${origin}/api/auth/callback`,
      response_type: 'code',
      scope: DRIVE_SCOPE,
      access_type: 'offline',
      // Whoever chose the wrong account must be able to choose again
      prompt: 'select_account consent',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256'
    })

    return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`, 302)
  })

  app.get('/auth/callback', async (c) => {
    setNoStore(c)
    if (!hasRequiredEnv(c.env)) {
      return c.redirect('/?auth_error=server_misconfigured', 302)
    }
    const origin = c.env.APP_ORIGIN.replace(/\/$/, '')
    const errorParam = c.req.query('error')
    const code = c.req.query('code')
    const state = c.req.query('state')

    const sealedPkce = getCookie(c, PKCE_COOKIE_NAME)
    deleteCookie(c, PKCE_COOKIE_NAME, authCookieOptions(origin))

    if (errorParam) {
      const safeError = ALLOWED_OAUTH_ERRORS.has(errorParam) ? errorParam : 'oauth_error'
      return c.redirect(`${origin}/?auth_error=${encodeURIComponent(safeError)}`, 302)
    }

    if (!code || !state) {
      return c.redirect(`${origin}/?auth_error=missing_code`, 302)
    }

    const pkce = await unsealCookiePayload<PkceCookieData>(
      PKCE_COOKIE_NAME,
      sealedPkce,
      c.env.COOKIE_ENCRYPTION_KEY
    )

    if (!pkce || !isUnexpired(pkce.exp) || !constantTimeStringEqual(pkce.state, state)) {
      return c.redirect(`${origin}/?auth_error=invalid_state`, 302)
    }

    const tokenRes = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: c.env.GOOGLE_CLIENT_ID,
        client_secret: c.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${origin}/api/auth/callback`,
        grant_type: 'authorization_code',
        code_verifier: pkce.code_verifier
      })
    })

    if (!tokenRes.ok) {
      return c.redirect(`${origin}/?auth_error=token_exchange_failed`, 302)
    }

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string
      refresh_token?: string
    }

    if (!tokenJson.refresh_token) {
      return c.redirect(`${origin}/?auth_error=no_refresh_token`, 302)
    }

    const sealedRt = await sealCookiePayload(
      REFRESH_COOKIE_NAME,
      {
        refresh_token: tokenJson.refresh_token,
        exp: Date.now() + REFRESH_COOKIE_MAX_AGE * 1000
      } satisfies RefreshCookieData,
      c.env.COOKIE_ENCRYPTION_KEY
    )

    setCookie(c, REFRESH_COOKIE_NAME, sealedRt, authCookieOptions(origin, REFRESH_COOKIE_MAX_AGE))

    return c.redirect(`${origin}/?auth=connected`, 302)
  })

  app.post('/auth/refresh', async (c) => {
    setNoStore(c)
    if (!hasRequiredEnv(c.env)) {
      return c.json({ error: 'server_misconfigured' }, 500)
    }
    if (!validateCsrfAndOrigin(c)) {
      return c.json({ error: 'forbidden_origin' }, 403)
    }

    const origin = c.env.APP_ORIGIN.replace(/\/$/, '')
    const sealed = getCookie(c, REFRESH_COOKIE_NAME)
    const data = await unsealCookiePayload<RefreshCookieData>(
      REFRESH_COOKIE_NAME,
      sealed,
      c.env.COOKIE_ENCRYPTION_KEY
    )

    if (!data?.refresh_token || !isUnexpired(data.exp)) {
      if (sealed) {
        deleteCookie(c, REFRESH_COOKIE_NAME, authCookieOptions(origin))
      }
      return c.json({ error: 'reauth_required' }, 401)
    }

    const tokenRes = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: c.env.GOOGLE_CLIENT_ID,
        client_secret: c.env.GOOGLE_CLIENT_SECRET,
        refresh_token: data.refresh_token,
        grant_type: 'refresh_token'
      })
    })

    if (!tokenRes.ok) {
      const errBody = (await tokenRes.json().catch(() => ({}))) as { error?: string }
      // Only clear refresh cookie when the grant itself is revoked/expired (NOT on invalid_client 401 server misconfig)
      if (errBody.error === 'invalid_grant') {
        deleteCookie(c, REFRESH_COOKIE_NAME, authCookieOptions(origin))
        return c.json({ error: 'reauth_required' }, 401)
      }
      return c.json({ error: 'upstream_error' }, 502)
    }

    const tokenJson = (await tokenRes.json()) as {
      access_token: string
      expires_in: number
      refresh_token?: string
    }

    // Re-seal cookie to slide expiration (or adopt rotated refresh token)
    const nextRefreshToken = tokenJson.refresh_token || data.refresh_token
    const sealedRt = await sealCookiePayload(
      REFRESH_COOKIE_NAME,
      {
        refresh_token: nextRefreshToken,
        exp: Date.now() + REFRESH_COOKIE_MAX_AGE * 1000
      } satisfies RefreshCookieData,
      c.env.COOKIE_ENCRYPTION_KEY
    )

    setCookie(c, REFRESH_COOKIE_NAME, sealedRt, authCookieOptions(origin, REFRESH_COOKIE_MAX_AGE))

    return c.json({
      access_token: tokenJson.access_token,
      expires_in: tokenJson.expires_in
    })
  })

  app.post('/auth/logout', async (c) => {
    setNoStore(c)
    if (!hasRequiredEnv(c.env)) {
      return c.json({ error: 'server_misconfigured' }, 500)
    }
    if (!validateCsrfAndOrigin(c)) {
      return c.json({ error: 'forbidden_origin' }, 403)
    }

    const origin = c.env.APP_ORIGIN.replace(/\/$/, '')
    const sealed = getCookie(c, REFRESH_COOKIE_NAME)
    const data = await unsealCookiePayload<RefreshCookieData>(
      REFRESH_COOKIE_NAME,
      sealed,
      c.env.COOKIE_ENCRYPTION_KEY
    )

    deleteCookie(c, REFRESH_COOKIE_NAME, authCookieOptions(origin))

    if (data?.refresh_token) {
      await fetchImpl('https://oauth2.googleapis.com/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: data.refresh_token })
      }).catch(() => {
        // Best-effort revoke
      })
    }

    return c.json({ ok: true })
  })

  return app
}

const app = createAuthApp()
export const onRequest = handle(app)
