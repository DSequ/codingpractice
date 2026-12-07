import { useCallback, useEffect, useState } from 'react'
import type { Book, NewBook } from '../types'
import { todayISO } from './dates'
import { loadBooks, loadTombstones, saveBooks, saveTombstones } from './storage'
import type { Tombstones } from './sync'
import { useSync } from './useSync'

function newId(): string {
  return crypto.randomUUID()
}

export function byRank(a: Book, b: Book): number {
  return a.rank - b.rank
}

interface Library {
  books: Book[]
  tombstones: Tombstones
}

export function useBooks() {
  const [library, setLibrary] = useState<Library>(() => ({ books: loadBooks(), tombstones: loadTombstones() }))
  const { books } = library

  useEffect(() => {
    saveBooks(library.books)
    saveTombstones(library.tombstones)
  }, [library])

  const sync = useSync(library, setLibrary)

  const updateBooks = useCallback((fn: (books: Book[]) => Book[]) => {
    setLibrary((prev) => ({ ...prev, books: fn(prev.books) }))
  }, [])

  /** New books jump to the front of the queue, keeping the order given. */
  const addBooks = useCallback(
    (items: NewBook[]) => {
      const now = new Date().toISOString()
      updateBooks((prev) => {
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
    },
    [updateBooks],
  )

  /**
   * Marking a book read stamps today's date unless the patch sets `finishedAt` itself
   * or the book already has one (so an accidental Read → To be read → Read keeps it).
   */
  const updateBook = useCallback(
    (id: string, patch: Partial<NewBook>) => {
      updateBooks((prev) =>
        prev.map((b) => {
          if (b.id !== id) return b
          const next = { ...b, ...patch, updatedAt: new Date().toISOString() }
          const justFinished = patch.status === 'read' && b.status !== 'read'
          if (justFinished && !('finishedAt' in patch) && !b.finishedAt) next.finishedAt = todayISO()
          return next
        }),
      )
    },
    [updateBooks],
  )

  const removeBook = useCallback((id: string) => {
    setLibrary((prev) => ({
      books: prev.books.filter((b) => b.id !== id),
      tombstones: { ...prev.tombstones, [id]: new Date().toISOString() },
    }))
  }, [])

  /** Undo a delete. The restored copy is stamped newer than the deletion so it wins on other devices. */
  const restoreBook = useCallback((book: Book) => {
    setLibrary((prev) => {
      if (prev.books.some((b) => b.id === book.id)) return prev
      const { [book.id]: _deleted, ...tombstones } = prev.tombstones
      return { books: [{ ...book, updatedAt: new Date().toISOString() }, ...prev.books], tombstones }
    })
  }, [])

  /**
   * Reorders the given books (e.g. the TBR queue) by reusing the ranks they
   * already hold, so books outside the list keep their positions.
   */
  const reorder = useCallback(
    (orderedIds: string[]) => {
      const now = new Date().toISOString()
      updateBooks((prev) => {
        const ids = new Set(orderedIds)
        const ranks = prev
          .filter((b) => ids.has(b.id))
          .map((b) => b.rank)
          .sort((a, b) => a - b)
        const newRank = new Map(orderedIds.map((id, i) => [id, ranks[i]]))
        return prev.map((b) => {
          const rank = newRank.get(b.id)
          return rank === undefined || rank === b.rank ? b : { ...b, rank, updatedAt: now }
        })
      })
    },
    [updateBooks],
  )

  return { books, addBooks, updateBook, removeBook, restoreBook, reorder, sync }
}
