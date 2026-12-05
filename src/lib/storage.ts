import type { Book } from '../types'

const STORAGE_KEY = 'tbr.library'
const SCHEMA_VERSION = 2

interface StoredLibrary {
  version: number
  books: Book[]
}

/** v1 had no queue order: rank books oldest-first so the earliest recs come up next. */
function migrateV1(books: Omit<Book, 'rank'>[]): Book[] {
  return [...books]
    .sort((a, b) => a.addedAt.localeCompare(b.addedAt))
    .map((book, index) => ({ ...book, rank: index }))
}

export function loadBooks(): Book[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as StoredLibrary
    if (!Array.isArray(parsed.books)) return []
    if (parsed.version === 1) return migrateV1(parsed.books)
    if (parsed.version !== SCHEMA_VERSION) return []
    return parsed.books
  } catch {
    return []
  }
}

export function saveBooks(books: Book[]): void {
  const payload: StoredLibrary = { version: SCHEMA_VERSION, books }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
}
