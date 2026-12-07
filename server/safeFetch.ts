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
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv4')
}
// Every range that embeds or tunnels an IPv4 address is refused outright rather than decoded:
// public sites are reached through their plain IPv4 addresses, never these forms.
// IPv4-mapped ::ffff:0:0/96 is refused by isIPv4Mapped() instead of here: Node's BlockList
// matches plain IPv4 addresses against a mapped subnet, so listing it would block every IPv4 site.
for (const [net, prefix] of [
  ['::', 96], // unspecified, loopback and IPv4-compatible
  ['::ffff:0:0:0', 96], // IPv4-translated
  ['64:ff9b::', 96], // NAT64
  ['64:ff9b:1::', 48], // local-use NAT64
  ['100::', 64], // discard
  ['2001::', 32], // Teredo
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4
  ['fc00::', 7], // unique local
  ['fe80::', 10], // link-local
  ['fec0::', 10], // site-local
  ['ff00::', 8], // multicast
] as const) {
  blocked.addSubnet(net, prefix, 'ipv6')
}

export class UnsafeUrlError extends Error {
  constructor(message = 'That link can’t be imported.') {
    super(message)
    this.name = 'UnsafeUrlError'
  }
}

/** The eight 16-bit groups of an IPv6 address, in any notation (compressed, hex or dotted tail). */
function ipv6Groups(address: string): number[] | null {
  let text = address.toLowerCase()
  const dotted = text.match(/^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/)
  if (dotted) {
    const [a, b, c, d] = dotted.slice(2).map(Number)
    if ([a, b, c, d].some((n) => n > 255)) return null
    text = `${dotted[1]}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`
  }
  const halves = text.split('::')
  if (halves.length > 2) return null
  const parse = (part: string) => (part === '' ? [] : part.split(':').map((g) => (/^[\da-f]{1,4}$/.test(g) ? parseInt(g, 16) : NaN)))
  const head = parse(halves[0])
  const tail = halves.length === 2 ? parse(halves[1]) : []
  const missing = 8 - head.length - tail.length
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null
  const groups = [...head, ...Array<number>(halves.length === 2 ? missing : 0).fill(0), ...tail]
  return groups.some(Number.isNaN) ? null : groups
}

export function isPublicAddress(address: string): boolean {
  const family = isIP(address)
  if (family === 4) return !blocked.check(address, 'ipv4')
  // A zone index (fe80::1%eth0) only ever names a local interface.
  if (family !== 6 || address.includes('%')) return false
  const groups = ipv6Groups(address)
  if (!groups || isIPv4Mapped(groups)) return false
  return !blocked.check(groups.map((g) => g.toString(16)).join(':'), 'ipv6')
}

/** ::ffff:0:0/96, in any notation (::ffff:127.0.0.1, ::ffff:7f00:1, 0:0:0:0:0:ffff:7f00:1). */
function isIPv4Mapped(groups: number[]): boolean {
  return groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff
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
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (isIP(host) === 6) {
    // The URL parser rewrites [::ffff:127.0.0.1] to [::ffff:7f00:1]; refuse the mapped range by its groups.
    const groups = ipv6Groups(host)
    if (!groups || isIPv4Mapped(groups)) throw new UnsafeUrlError()
  }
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
