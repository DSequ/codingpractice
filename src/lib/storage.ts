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

const TOMBSTONES_KEY = 'tbr.tombstones'

/** Deleted book ids -> deletion time, kept until the sync server has them. */
export function loadTombstones(): Record<string, string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(TOMBSTONES_KEY) ?? '{}') as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {}
  } catch {
    return {}
  }
}

export function saveTombstones(tombstones: Record<string, string>): void {
  localStorage.setItem(TOMBSTONES_KEY, JSON.stringify(tombstones))
}
