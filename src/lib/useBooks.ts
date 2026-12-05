import { useCallback, useEffect, useState } from 'react'
import type { Book, NewBook } from '../types'
import { loadBooks, saveBooks } from './storage'

function newId(): string {
  return crypto.randomUUID()
}

export function byRank(a: Book, b: Book): number {
  return a.rank - b.rank
}

export function useBooks() {
  const [books, setBooks] = useState<Book[]>(loadBooks)

  useEffect(() => {
    saveBooks(books)
  }, [books])

  /** New books jump to the front of the queue, keeping the order given. */
  const addBooks = useCallback((items: NewBook[]) => {
    const now = new Date().toISOString()
    setBooks((prev) => {
      const firstRank = prev.reduce((min, b) => Math.min(min, b.rank), 0) - items.length
      const created = items.map((item, i) => ({
        ...item,
        id: newId(),
        rank: firstRank + i,
        addedAt: now,
        updatedAt: now,
      }))
      return [...created, ...prev]
    })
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

  /**
   * Reorders the given books (e.g. the TBR queue) by reusing the ranks they
   * already hold, so books outside the list keep their positions.
   */
  const reorder = useCallback((orderedIds: string[]) => {
    setBooks((prev) => {
      const ids = new Set(orderedIds)
      const ranks = prev
        .filter((b) => ids.has(b.id))
        .map((b) => b.rank)
        .sort((a, b) => a - b)
      const newRank = new Map(orderedIds.map((id, i) => [id, ranks[i]]))
      return prev.map((b) => (newRank.has(b.id) ? { ...b, rank: newRank.get(b.id)! } : b))
    })
  }, [])

  return { books, addBooks, updateBook, removeBook, restoreBook, reorder }
}
