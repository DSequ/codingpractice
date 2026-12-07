import { requireIdentity, type VerifiedIdentity } from '../cursor/identity.js'

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } })
}

export function errorJson(message: string, status: number): Response {
  return json({ error: message }, status)
}

/**
 * Rejects cross-site writes: browsers can't send `application/json` cross-origin
 * without a CORS preflight (which we never approve), and Origin must match.
 * Behind the published host's proxy, `request.url` names an internal host, so the
 * browser's own Sec-Fetch-Site verdict comes first, then the forwarded host.
 */
export function rejectCrossSite(request: Request): Response | null {
  if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) {
    return errorJson('Expected JSON.', 415)
  }
  const fetchSite = request.headers.get('sec-fetch-site')
  if (fetchSite) {
    return fetchSite === 'same-origin' || fetchSite === 'none' ? null : errorJson('Cross-site request refused.', 403)
  }
  const origin = request.headers.get('origin')
  if (!origin) return null
  let originHost: string
  try {
    originHost = new URL(origin).host
  } catch {
    return errorJson('Cross-site request refused.', 403)
  }
  const hosts = [
    new URL(request.url).host,
    request.headers.get('host'),
    ...(request.headers.get('x-forwarded-host') ?? '').split(','),
  ].map((h) => h?.trim().toLowerCase())
  return hosts.includes(originHost.toLowerCase()) ? null : errorJson('Cross-site request refused.', 403)
}

export interface Viewer {
  identity: VerifiedIdentity
  /** Row owner key. Preview deployments get their own namespace so they never touch production data. */
  owner: string
}

export async function requireViewer(request: Request): Promise<Viewer | Response> {
  const identity = await requireIdentity(request)
  if (identity instanceof Response) return identity
  const owner = identity.stage === 'preview' ? `preview:${identity.sub}` : identity.sub
  return { identity, owner }
}

export async function readJson<T>(request: Request, maxBytes: number): Promise<T | Response> {
  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > maxBytes) return errorJson('Request too large.', 413)
  const text = await request.text()
  if (text.length > maxBytes) return errorJson('Request too large.', 413)
  try {
    return JSON.parse(text) as T
  } catch {
    return errorJson('Invalid JSON.', 400)
  }
}
