import { lookup, type LookupAddress, type LookupOptions } from 'node:dns'
import { BlockList, isIP } from 'node:net'
import { Agent, fetch } from 'undici'

/**
 * Fetches a user-supplied URL without letting it reach private networks
 * (SSRF). The address check runs inside the socket's DNS lookup, so it holds
 * for every redirect hop and can't be bypassed by DNS rebinding.
 */

const MAX_BYTES = 3 * 1024 * 1024
const MAX_REDIRECTS = 4
const TIMEOUT_MS = 10_000

const blocked = new BlockList()
for (const [net, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 3],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv4')
}
for (const [net, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
  ['64:ff9b::', 96],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv6')
}

export class UnsafeUrlError extends Error {
  constructor(message = 'That link can’t be imported.') {
    super(message)
    this.name = 'UnsafeUrlError'
  }
}

export function isPublicAddress(address: string): boolean {
  const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)
  if (mapped) return isPublicAddress(mapped[1])
  const family = isIP(address)
  if (family === 0) return false
  return !blocked.check(address, family === 4 ? 'ipv4' : 'ipv6')
}

type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void

function guardedLookup(hostname: string, options: LookupOptions, callback: LookupCallback) {
  lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, [])
    if (addresses.length === 0 || addresses.some((a) => !isPublicAddress(a.address))) {
      return callback(Object.assign(new UnsafeUrlError(), { code: 'EBLOCKED' }), [])
    }
    if (options.all) return callback(null, addresses)
    callback(null, addresses[0].address, addresses[0].family)
  })
}

// HTTP/1.1 only: undici's HTTP/2 client rejects some CDNs' compressed responses (content-length mismatch).
const agent = new Agent({ allowH2: false, connect: { lookup: guardedLookup as never } })

export function parsePublicUrl(raw: string): URL {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new UnsafeUrlError('That doesn’t look like a link.')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new UnsafeUrlError('Only web links can be imported.')
  if (url.username || url.password) throw new UnsafeUrlError()
  if (url.port && url.port !== '80' && url.port !== '443') throw new UnsafeUrlError()
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (isIP(host) && !isPublicAddress(host)) throw new UnsafeUrlError()
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal')) throw new UnsafeUrlError()
  return url
}

export interface FetchedPage {
  url: URL
  contentType: string
  body: string
}

export async function fetchPublicPage(raw: string): Promise<FetchedPage> {
  let url = parsePublicUrl(raw)
  const signal = AbortSignal.timeout(TIMEOUT_MS)

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(url, {
      dispatcher: agent,
      redirect: 'manual',
      signal,
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; TBRShelf/1.0; reading-list import)',
        accept: 'text/html,application/xhtml+xml',
      },
    })
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location')
      await res.body?.cancel()
      if (!location) throw new UnsafeUrlError('That page redirected somewhere unexpected.')
      url = parsePublicUrl(new URL(location, url).toString())
      continue
    }
    if (!res.ok) {
      await res.body?.cancel()
      throw new Error(`The site responded ${res.status}.`)
    }
    const contentType = res.headers.get('content-type') ?? ''
    if (!/text\/html|application\/xhtml|text\/plain/i.test(contentType)) {
      await res.body?.cancel()
      throw new Error('That link isn’t a web page.')
    }
    return { url, contentType, body: await readCapped(res.body) }
  }
  throw new UnsafeUrlError('Too many redirects.')
}

async function readCapped(stream: AsyncIterable<Uint8Array> | null): Promise<string> {
  if (!stream) return ''
  const decoder = new TextDecoder()
  let size = 0
  let text = ''
  // Breaking out of the loop cancels the underlying stream.
  for await (const chunk of stream) {
    size += chunk.byteLength
    text += decoder.decode(chunk, { stream: true })
    if (size >= MAX_BYTES) break
  }
  return text + decoder.decode()
}
