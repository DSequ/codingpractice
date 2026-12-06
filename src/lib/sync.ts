import type { Book } from '../types'

/**
 * Last-write-wins sync between this device's library and the server copy.
 * Every book carries `updatedAt`; deletions are remembered as tombstones
 * (id -> deletedAt) until the server has them, so other devices drop the book too.
 */

export type Tombstones = Record<string, string>

export interface RemoteRow {
  id: string
  data: Book | null
  updatedAt: string
  deleted: boolean
}

export interface Change {
  id: string
  data: Book | null
  updatedAt: string
  deleted: boolean
}

function isBook(value: unknown): value is Book {
  const b = value as Book | null
  return !!b && typeof b === 'object' && typeof b.title === 'string' && typeof b.updatedAt === 'string'
}

export function mergeRemote(
  books: Book[],
  tombstones: Tombstones,
  remote: RemoteRow[],
): { books: Book[]; tombstones: Tombstones; changed: boolean } {
  const byId = new Map(books.map((b) => [b.id, b]))
  const nextTombstones = { ...tombstones }
  let changed = false

  for (const row of remote) {
    const local = byId.get(row.id)
    const deletedAt = nextTombstones[row.id]
    if (row.deleted) {
      if (local && local.updatedAt <= row.updatedAt) {
        byId.delete(row.id)
        changed = true
      }
      continue
    }
    if (!isBook(row.data)) continue
    if (deletedAt && deletedAt >= row.updatedAt) continue
    if (!local || row.updatedAt > local.updatedAt) {
      byId.set(row.id, { ...row.data, id: row.id, updatedAt: row.updatedAt })
      if (deletedAt) delete nextTombstones[row.id]
      changed = true
    }
  }

  return { books: changed ? [...byId.values()] : books, tombstones: nextTombstones, changed }
}

/** Local edits the server hasn't seen. `known` is the server's updatedAt per id, as last observed. */
export function pendingChanges(books: Book[], tombstones: Tombstones, known: Map<string, string>): Change[] {
  const newer = (id: string, at: string) => {
    const seen = known.get(id)
    return seen === undefined || at > seen
  }
  return [
    ...books.filter((b) => newer(b.id, b.updatedAt)).map((b) => ({ id: b.id, data: b, updatedAt: b.updatedAt, deleted: false })),
    ...Object.entries(tombstones)
      .filter(([id, at]) => newer(id, at))
      .map(([id, at]) => ({ id, data: null, updatedAt: at, deleted: true })),
  ]
}
