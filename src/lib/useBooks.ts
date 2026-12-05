import { useCallback, useEffect, useState } from 'react'
import type { Book, NewBook } from '../types'
import { loadBooks, saveBooks } from './storage'

function newId(): string {
  return crypto.randomUUID()
}

export function useBooks() {
  const [books, setBooks] = useState<Book[]>(loadBooks)

  useEffect(() => {
    saveBooks(books)
  }, [books])

  const addBooks = useCallback((items: NewBook[]) => {
    const now = new Date().toISOString()
    const created = items.map((item) => ({ ...item, id: newId(), addedAt: now, updatedAt: now }))
    setBooks((prev) => [...created, ...prev])
    return created
  }, [])

  const updateBook = useCallback((id: string, patch: Partial<NewBook>) => {
    setBooks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, ...patch, updatedAt: new Date().toISOString() } : b)),
    )
  }, [])

  const removeBook = useCallback((id: string) => {
    setBooks((prev) => prev.filter((b) => b.id !== id))
  }, [])

  const restoreBook = useCallback((book: Book) => {
    setBooks((prev) => (prev.some((b) => b.id === book.id) ? prev : [book, ...prev]))
  }, [])

  return { books, addBooks, updateBook, removeBook, restoreBook }
}
