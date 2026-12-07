import type { ExtractedBook } from './extractBooks.js'

/**
 * nytimes.com blocks automated page fetches, so NYT best-seller links go
 * through the official Books API (free key: developer.nytimes.com). Without
 * NYT_API_KEY we return clearly labeled sample data.
 */

const API = 'https://api.nytimes.com/svc/books/v3'
const OVERVIEW_LISTS = ['combined-print-and-e-book-fiction', 'combined-print-and-e-book-nonfiction']

interface NytBook {
  rank: number
  title: string
  author: string
  book_image?: string
  primary_isbn13?: string
}

export interface NytResult {
  listName: string
  books: (ExtractedBook & { isbn?: string })[]
  sample: boolean
}

export function nytListFromUrl(url: URL): { list: string | null; date: string } | null {
  if (!/(^|\.)nytimes\.com$/.test(url.hostname)) return null
  const match = url.pathname.match(/^\/books\/best-sellers\/(?:(\d{4})\/(\d{2})\/(\d{2})\/)?([a-z0-9-]+)?\/?$/)
  if (!match) return null
  const [, y, m, d, list] = match
  return { list: list ?? null, date: y ? `${y}-${m}-${d}` : 'current' }
}

const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with'])

/** The API returns titles in ALL CAPS. */
export function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split(' ')
    .map((w, i) => (i > 0 && SMALL_WORDS.has(w) ? w : w.replace(/^\p{L}/u, (c) => c.toUpperCase())))
    .join(' ')
}

function toBook(b: NytBook, listLabel: string): NytResult['books'][number] {
  return {
    title: titleCase(b.title),
    author: b.author,
    coverUrl: b.book_image?.startsWith('https://') ? b.book_image : undefined,
    isbn: b.primary_isbn13 || undefined,
    raw: `NYT ${listLabel} · #${b.rank}`,
  }
}

async function getList(list: string, date: string, key: string) {
  const url = `${API}/lists/${date}/${encodeURIComponent(list)}.json?api-key=${encodeURIComponent(key)}`
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) })
  if (res.status === 404) throw new Error('NYT doesn’t have that list.')
  if (!res.ok) throw new Error(`The NYT Books API responded ${res.status}.`)
  const data = (await res.json()) as { results: { display_name: string; books: NytBook[] } }
  return data.results
}

const SAMPLE: NytBook[] = [
  { rank: 1, title: 'THE WOMEN', author: 'Kristin Hannah' },
  { rank: 2, title: 'JAMES', author: 'Percival Everett' },
  { rank: 3, title: 'INTERMEZZO', author: 'Sally Rooney' },
  { rank: 4, title: 'THE GOD OF THE WOODS', author: 'Liz Moore' },
  { rank: 5, title: 'FUNNY STORY', author: 'Emily Henry' },
]

export async function importNytList(target: { list: string | null; date: string }): Promise<NytResult> {
  const key = process.env.NYT_API_KEY?.trim()
  if (!key) {
    return { listName: 'Sample list', books: SAMPLE.map((b) => toBook(b, 'sample')), sample: true }
  }
  const lists = target.list ? [target.list] : OVERVIEW_LISTS
  const results = await Promise.all(lists.map((l) => getList(l, target.date, key)))
  return {
    listName: results.map((r) => r.display_name).join(' + '),
    books: results.flatMap((r) => r.books.map((b) => toBook(b, r.display_name))),
    sample: false,
  }
}
