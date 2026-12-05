export type BookStatus = 'tbr' | 'reading' | 'read'

export const STATUS_LABELS: Record<BookStatus, string> = {
  tbr: 'To be read',
  reading: 'Reading',
  read: 'Read',
}

export const STATUSES: BookStatus[] = ['tbr', 'reading', 'read']

/** How a book entered the library. New importers (url, screenshot) add values here. */
export type AddedVia = 'manual' | 'text-import' | 'url-import' | 'screenshot-import'

export interface Book {
  id: string
  title: string
  author: string
  status: BookStatus
  coverUrl?: string
  /** Free-form origin, e.g. "@booksandlattes on Instagram". */
  source?: string
  sourceUrl?: string
  notes?: string
  year?: number
  openLibraryKey?: string
  addedVia: AddedVia
  addedAt: string
  updatedAt: string
}

export type NewBook = Omit<Book, 'id' | 'addedAt' | 'updatedAt'>
