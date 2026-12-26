interface MiddlewareEnv {
  APP_ORIGIN?: string
}

export function resolvePagesDevRedirect(
  requestUrlString: string,
  appOrigin?: string
): string | null {
  if (!appOrigin) return null

  let requestUrl: URL
  let targetOrigin: URL
  try {
    requestUrl = new URL(requestUrlString)
    targetOrigin = new URL(appOrigin)
  } catch {
    return null
  }

  if (targetOrigin.protocol !== 'https:' && targetOrigin.protocol !== 'http:') {
    return null
  }

  const reqHost = requestUrl.hostname.toLowerCase()
  const targetHost = targetOrigin.hostname.toLowerCase()
  if (!reqHost.endsWith('.pages.dev') || targetHost.endsWith('.pages.dev')) {
    return null
  }
  if (requestUrl.origin === targetOrigin.origin) {
    return null
  }

  return `${targetOrigin.origin}${requestUrl.pathname}${requestUrl.search}`
}

export const onRequest: PagesFunction<MiddlewareEnv> = async (context) => {
  const destination = resolvePagesDevRedirect(context.request.url, context.env.APP_ORIGIN)
  if (destination) {
    return new Response(null, {
      status: 308,
      headers: {
        Location: destination,
        'Cache-Control': 'no-store'
      }
    })
  }
  return await context.next()
}
