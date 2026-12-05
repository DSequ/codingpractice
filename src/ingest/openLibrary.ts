const SEARCH_URL = 'https://openlibrary.org/search.json'
const FIELDS = 'key,title,author_name,cover_i,first_publish_year'

export interface BookMatch {
  title: string
  author: string
  coverUrl?: string
  year?: number
  openLibraryKey: string
}

interface SearchDoc {
  key: string
  title: string
  author_name?: string[]
  cover_i?: number
  first_publish_year?: number
}

export function coverUrlFromId(coverId: number, size: 'S' | 'M' | 'L' = 'M'): string {
  return `https://covers.openlibrary.org/b/id/${coverId}-${size}.jpg`
}

/** `default=false` makes missing covers 404 so the UI falls back to a placeholder. */
export function coverUrlFromIsbn(isbn: string, size: 'S' | 'M' | 'L' = 'M'): string {
  return `https://covers.openlibrary.org/b/isbn/${isbn}-${size}.jpg?default=false`
}

function toMatch(doc: SearchDoc): BookMatch {
  return {
    title: doc.title,
    author: doc.author_name?.slice(0, 2).join(' & ') ?? '',
    coverUrl: doc.cover_i ? coverUrlFromId(doc.cover_i) : undefined,
    year: doc.first_publish_year,
    openLibraryKey: doc.key,
  }
}

async function search(params: Record<string, string>, limit: number, signal?: AbortSignal) {
  const query = new URLSearchParams({ ...params, fields: FIELDS, limit: String(limit) })
  const res = await fetch(`${SEARCH_URL}?${query}`, { signal })
  if (!res.ok) throw new Error(`Open Library responded ${res.status}`)
  const data = (await res.json()) as { docs: SearchDoc[] }
  return data.docs
}

/** Free-text search, most relevant first. */
export async function searchBooks(q: string, limit = 5, signal?: AbortSignal): Promise<BookMatch[]> {
  return (await search({ q }, limit, signal)).map(toMatch)
}

/** Best single match for a title (and author, when known). Prefers results that have a cover. */
export async function findBook(
  title: string,
  author: string,
  signal?: AbortSignal,
): Promise<BookMatch | null> {
  const params: Record<string, string> = { title }
  if (author) params.author = author
  let docs = await search(params, 5, signal)
  // Swapped or misspelled authors are common in captions; retry on the whole string.
  if (docs.length === 0 && author) docs = await search({ q: `${title} ${author}` }, 5, signal)
  if (docs.length === 0) return null
  return toMatch(docs.find((d) => d.cover_i) ?? docs[0])
}

/** Runs `worker` over `items` with bounded concurrency so we stay polite to the free API. */
export async function mapWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const item = items[next++]
      await worker(item)
    }
  })
  await Promise.all(runners)
}
