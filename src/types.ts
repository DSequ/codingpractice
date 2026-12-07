export type BookStatus = 'tbr' | 'reading' | 'paused' | 'read' | 'dnf'

export const STATUS_LABELS: Record<BookStatus, string> = {
  tbr: 'To be read',
  reading: 'Reading',
  paused: 'Paused',
  read: 'Read',
  dnf: 'Did not finish',
}

export const STATUSES: BookStatus[] = ['tbr', 'reading', 'paused', 'read', 'dnf']

/** How a book entered the library. New importers add values here. */
export type AddedVia = 'manual' | 'text-import' | 'url-import' | 'screenshot-import' | 'csv-import'

export interface Book {
  id: string
  title: string
  author: string
  status: BookStatus
  /** Position in the "Up next" queue; lower reads sooner. Kept for every book so status changes don't lose it. */
  rank: number
  coverUrl?: string
  /** Free-form origin, e.g. "@booksandlattes on Instagram". */
  source?: string
  sourceUrl?: string
  notes?: string
  year?: number
  isbn?: string
  openLibraryKey?: string
  /** 0.5–5 in half-star steps; absent when unrated. */
  rating?: number
  /** Local calendar date (`YYYY-MM-DD`) the book was finished; counts toward that year when status is "read". */
  finishedAt?: string
  addedVia: AddedVia
  addedAt: string
  updatedAt: string
}

export type NewBook = Omit<Book, 'id' | 'rank' | 'addedAt' | 'updatedAt'>
