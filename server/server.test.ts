import { describe, expect, it } from 'vitest'
import { extractBooks } from './extractBooks.js'
import { nytListFromUrl, titleCase } from './nyt.js'
import { isPublicAddress, parsePublicUrl } from './safeFetch.js'

describe('extractBooks', () => {
  it('reads schema.org microdata (Goodreads lists)', () => {
    const html = `<table><tr itemscope itemtype="http://schema.org/Book">
      <td><a class="bookTitle"><span itemprop="name">The Hunger Games (The Hunger Games, #1)</span></a>
      by <span itemprop="author" itemscope itemtype="http://schema.org/Person"><a><span itemprop="name">Suzanne Collins</span></a></span></td>
    </tr></table>`
    expect(extractBooks(html).books).toMatchObject([{ title: 'The Hunger Games', author: 'Suzanne Collins' }])
  })

  it('reads JSON-LD Book entries, including inside an ItemList', () => {
    const ld = {
      '@type': 'ItemList',
      itemListElement: [{ item: { '@type': 'Book', name: 'James', author: { '@type': 'Person', name: 'Percival Everett' } } }],
    }
    const html = `<script type="application/ld+json">${JSON.stringify(ld)}</script>`
    expect(extractBooks(html).books).toMatchObject([{ title: 'James', author: 'Percival Everett' }])
  })

  it('reads Title/Author tables and keeps only the first line of a cell', () => {
    const html = `<table><tr><th>#</th><th>Title</th><th>Author</th></tr>
      <tr><td>1</td><td><i>The Stranger</i><br>The Outsider</td><td>Albert Camus<sup>[1]</sup></td></tr></table>`
    expect(extractBooks(html).books).toMatchObject([{ title: 'The Stranger', author: 'Albert Camus' }])
  })

  it.each([
    ['Good Material: A Read with Jenna Pick', 'Good Material'],
    ['Daisy Jones & The Six (Reese’s Book Club)', 'Daisy Jones & The Six'],
    ['Lessons in Chemistry: A GMA Book Club Pick', 'Lessons in Chemistry'],
    ['The Club', 'The Club'],
    ['Children of Time: A Novel of Big Ideas', 'Children of Time: A Novel of Big Ideas'],
  ])('strips publisher promo tags from %s', (raw, title) => {
    const ld = { '@type': 'Book', name: raw, author: 'Someone' }
    const html = `<script type="application/ld+json">${JSON.stringify(ld)}</script>`
    expect(extractBooks(html).books[0].title).toBe(title)
  })

  it('falls back to main-content text without nav or scripts', () => {
    const page = extractBooks('<nav>Home - Books</nav><main><p>Circe by Madeline Miller</p><script>x()</script></main>')
    expect(page.books).toEqual([])
    expect(page.text).toBe('Circe by Madeline Miller')
  })
})

describe('safeFetch guards', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1'])(
    'blocks %s',
    (ip) => expect(isPublicAddress(ip)).toBe(false),
  )

  it.each([
    // IPv4-mapped, in every notation the URL parser or DNS can produce
    '::ffff:7f00:1',
    '::FFFF:7F00:0001',
    '0:0:0:0:0:ffff:7f00:1',
    '0000:0000:0000:0000:0000:ffff:7f00:0001',
    '::ffff:a00:1',
    '::ffff:a9fe:a9fe',
    '::ffff:c0a8:101',
    '::ffff:0:0',
    // mapped public IPv4 too: the whole ::ffff:0:0/96 range is refused
    '::ffff:151.101.1.164',
    '::ffff:9765:1a4',
    // other ranges that embed or tunnel IPv4
    '::7f00:1',
    '::127.0.0.1',
    '::ffff:0:7f00:1',
    '64:ff9b::7f00:1',
    '64:ff9b:1::1',
    '2002:7f00:1::1',
    '2001:0:4136:e378:8000:63bf:3fff:fdd2',
    // local, reserved and malformed
    '::',
    'fe80::1%eth0',
    'fec0::1',
    'ff02::1',
    '100::1',
    '2001:db8::1',
    '192.0.2.1',
    '203.0.113.9',
    '::ffff:300.1.1.1',
    '1::2::3',
    'not-an-ip',
  ])('blocks %s', (ip) => expect(isPublicAddress(ip)).toBe(false))

  it('allows public addresses', () => {
    expect(isPublicAddress('151.101.1.164')).toBe(true)
    expect(isPublicAddress('2606:4700::1')).toBe(true)
    expect(isPublicAddress('2001:4860:4860::8888')).toBe(true)
  })

  it.each([
    'file:///etc/passwd',
    'http://localhost/',
    'http://localhost./',
    'http://127.0.0.1/',
    'http://2130706433/',
    'http://0x7f.0.0.1/',
    'http://017700000001/',
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://[::ffff:7f00:1]/',
    'http://[0:0:0:0:0:ffff:7f00:1]/',
    'http://[::ffff:a9fe:a9fe]/latest/meta-data/',
    'http://[::ffff:10.0.0.1]/',
    'http://[::ffff:151.101.1.164]/',
    'http://[::FFFF:7F00:1]/',
    'http://[64:ff9b::a9fe:a9fe]/',
    'https://user:pw@example.com/',
    'https://example.com:8080/',
  ])('rejects %s', (url) => expect(() => parsePublicUrl(url)).toThrow())

  it('accepts public links', () => {
    expect(parsePublicUrl('https://www.nytimes.com/books/best-sellers/').hostname).toBe('www.nytimes.com')
    expect(parsePublicUrl('http://[2606:4700::1]/').hostname).toBe('[2606:4700::1]')
  })
})

describe('nyt', () => {
  it('maps best-seller URLs to API lists', () => {
    expect(nytListFromUrl(new URL('https://www.nytimes.com/books/best-sellers/'))).toEqual({ list: null, date: 'current' })
    expect(nytListFromUrl(new URL('https://www.nytimes.com/books/best-sellers/2024/10/06/hardcover-fiction/'))).toEqual({
      list: 'hardcover-fiction',
      date: '2024-10-06',
    })
    expect(nytListFromUrl(new URL('https://www.nytimes.com/2024/10/01/books/review/x.html'))).toBeNull()
  })

  it('title-cases API titles', () => {
    expect(titleCase('THE GOD OF THE WOODS')).toBe('The God of the Woods')
  })
})
