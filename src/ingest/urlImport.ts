import { coverUrlFromIsbn } from './openLibrary'
import { parseBookList } from './parseBookList'
import type { Candidate, ImportResult } from './types'

interface ImportUrlResponse {
  source: 'nyt' | 'page'
  pageTitle: string
  books: { title: string; author: string; coverUrl?: string; isbn?: string; raw: string }[]
  text: string
  sample: boolean
  error?: string
}

/**
 * Pages are fetched by the app's server (`api/import-url`): browsers can't read
 * other sites' pages, and the server can call the NYT Books API with its key.
 */
export async function importFromUrl(url: string): Promise<ImportResult> {
  let res: Response
  try {
    res = await fetch('/api/import-url', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url }),
    })
  } catch {
    throw new Error('Couldn’t reach the app’s server. Check your connection.')
  }
  const data = (await res.json().catch(() => null)) as ImportUrlResponse | null
  if (res.status === 404 || !data) throw new Error('Link import needs the published app’s server.')
  if (!res.ok) throw new Error(data.error ?? 'Couldn’t import that link.')

  const candidates: Candidate[] =
    data.books.length > 0
      ? data.books.map((b) => ({
          id: crypto.randomUUID(),
          title: b.title,
          author: b.author,
          coverUrl: b.coverUrl ?? (b.isbn ? coverUrlFromIsbn(b.isbn) : undefined),
          isbn: b.isbn,
          confidence: 'high',
          raw: b.raw,
          enrichment: 'idle',
        }))
      : parseBookList(data.text)

  return {
    candidates,
    text: data.text || undefined,
    sourceLabel: data.sample ? undefined : data.pageTitle || undefined,
    notice: data.sample
      ? 'Sample data: add an NYT API key to the published app to import real New York Times lists.'
      : undefined,
  }
}
