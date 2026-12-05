import type { Book } from '../types'

const STORAGE_KEY = 'tbr.library'
const SCHEMA_VERSION = 1

interface StoredLibrary {
  version: number
  books: Book[]
}

export function loadBooks(): Book[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as StoredLibrary
    if (parsed.version !== SCHEMA_VERSION || !Array.isArray(parsed.books)) return []
    return parsed.books
  } catch {
    return []
  }
}

export function saveBooks(books: Book[]): void {
  const payload: StoredLibrary = { version: SCHEMA_VERSION, books }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
}
