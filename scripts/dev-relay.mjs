// Local testing only: sits between `tailscale serve` and `wrangler pages dev`.
//
// When a request's Host is the Tailscale name, wrangler rewrites the Origin header to its own
// address, so /api/auth/refresh rightly answers 403 (forbidden_origin) and Drive never connects.
// Sending wrangler its own Host leaves Origin as the browser sent it. The app's check stays as is.
import { createServer, request } from 'node:http'

const LISTEN_PORT = 8799
const TARGET_PORT = 8788

const server = createServer((req, res) => {
  const upstream = request(
    {
      host: '127.0.0.1',
      port: TARGET_PORT,
      path: req.url,
      method: req.method,
      headers: { ...req.headers, host: `localhost:${TARGET_PORT}` }
    },
    (reply) => {
      res.writeHead(reply.statusCode ?? 502, reply.headers)
      reply.pipe(res)
    }
  )
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('pnpm dev:pages が起動していません。\n')
  })
  req.pipe(upstream)
})

server.on('error', (err) => {
  process.stderr.write(`中継を起動できませんでした: ${err.message}\n`)
  process.exit(1)
})
server.listen(LISTEN_PORT, '127.0.0.1', () => {
  process.stdout.write(
    `中継中: http://127.0.0.1:${LISTEN_PORT} → http://localhost:${TARGET_PORT}\n`
  )
})
