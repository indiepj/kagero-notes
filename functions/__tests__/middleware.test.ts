// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { onRequest } from '../_middleware'

function makeContext(url: string, appOrigin?: string) {
  const next = vi.fn(async () => new Response('ok', { status: 200 }))
  const ctx = {
    request: new Request(url),
    env: appOrigin !== undefined ? { APP_ORIGIN: appOrigin } : {},
    next
  } as unknown as Parameters<typeof onRequest>[0]
  return { ctx, next }
}

describe('pages.dev redirect middleware', () => {
  it('redirects *.pages.dev requests to APP_ORIGIN with 308 and preserves path/query', async () => {
    const { ctx: rootCtx, next: rootNext } = makeContext(
      'https://kagero-notes.pages.dev/',
      'https://kagero.indiepj.com'
    )
    const rootRes = await onRequest(rootCtx)
    expect(rootRes.status).toBe(308)
    expect(rootRes.headers.get('Location')).toBe('https://kagero.indiepj.com/')
    expect(rootRes.headers.get('Cache-Control')).toBe('no-store')
    expect(rootNext).not.toHaveBeenCalled()

    const { ctx: subCtx, next: subNext } = makeContext(
      'https://abc.kagero-notes.pages.dev/foo?bar=1',
      'https://kagero.indiepj.com/'
    )
    const subRes = await onRequest(subCtx)
    expect(subRes.status).toBe(308)
    expect(subRes.headers.get('Location')).toBe('https://kagero.indiepj.com/foo?bar=1')
    expect(subRes.headers.get('Cache-Control')).toBe('no-store')
    expect(subNext).not.toHaveBeenCalled()
  })

  it('passes through for custom domain, localhost, unset APP_ORIGIN, and pages.dev APP_ORIGIN', async () => {
    for (const [url, origin] of [
      ['https://kagero.indiepj.com/', 'https://kagero.indiepj.com'],
      ['http://localhost:8788/', 'http://localhost:8788'],
      ['https://kagero-notes.pages.dev/', undefined],
      ['https://kagero-notes.pages.dev/', 'https://kagero-notes.pages.dev']
    ] as const) {
      const { ctx, next } = makeContext(url, origin)
      const res = await onRequest(ctx)
      expect(res.status).toBe(200)
      expect(next).toHaveBeenCalledOnce()
    }
  })
})
