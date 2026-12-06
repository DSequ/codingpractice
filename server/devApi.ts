import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin, ViteDevServer } from 'vite'

/**
 * Serves `api/*.ts` during `vite dev` with the same web-standard signature the
 * host uses (`export async function GET(request: Request)`), so sync and link
 * import work locally against in-memory Postgres (PGlite) and a simulated viewer.
 */
export function devApi(): Plugin {
  return {
    name: 'tbr-dev-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const match = req.url?.match(/^\/api\/([a-z0-9-]+)(?:\?|$)/)
        if (!match) return next()
        handle(server, match[1], req, res).catch((error: unknown) => {
          server.config.logger.error(`[api] ${match[1]}: ${String(error)}`)
          if (!res.headersSent) res.statusCode = 500
          res.end(JSON.stringify({ error: 'Server error' }))
        })
      })
    },
  }
}

async function handle(server: ViteDevServer, name: string, req: IncomingMessage, res: ServerResponse) {
  const mod = (await server.ssrLoadModule(`/api/${name}.ts`)) as Record<string, unknown>
  const handler = mod[req.method ?? 'GET']
  if (typeof handler !== 'function') {
    res.statusCode = 405
    res.end()
    return
  }
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') headers.set(key, value)
    else if (Array.isArray(value)) value.forEach((v) => headers.append(key, v))
  }
  const request = new Request(`http://${req.headers.host ?? 'localhost'}${req.url}`, {
    method: req.method,
    headers,
    body: chunks.length ? Buffer.concat(chunks) : undefined,
  })
  const response = (await handler(request)) as Response
  res.statusCode = response.status
  response.headers.forEach((value, key) => res.setHeader(key, value))
  res.end(Buffer.from(await response.arrayBuffer()))
}
